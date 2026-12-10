#!/usr/bin/env node
/**
 * 用户管理 HTTP 全链路（空数据库）：
 * admin 建用户（临时密码）→ 登录被要求改密 → 改密后正常登录 → 强制下线旧 token 401
 * → 编辑邮箱 → 批量改分组 → 软删除 → 登录 403 → 默认列表不含 → 筛选可见 → 导出 CSV。
 *
 *   PORT=3107 DATABASE_PATH=./data/user-smoke.db AI_BASE_URL= AI_API_KEY= AI_MODEL= node server/dist/index.js
 *   BASE_URL=http://127.0.0.1:3107 node server/scripts/admin-users-smoke.mjs
 */
const base = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const suffix = Date.now().toString(36);
const adminName = `um_admin_${suffix}`;
const userName = `um_user_${suffix}`;
const newEmail = `${userName}.edited@example.com`;

async function request(path, options = {}) {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(options.headers ?? {}),
    },
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { response, body };
}

async function waitHealth() {
  for (let i = 0; i < 40; i += 1) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      // 等待服务
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("服务端未就绪");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  await waitHealth();
  console.log(`WordFloat 用户管理冒烟：${base}\n`);

  const admin = await request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      username: adminName,
      email: `${adminName}@example.com`,
      password: "password123",
    }),
  });
  assert(admin.response.status === 201 && admin.body.user.role === "admin", "admin 注册失败");
  const session = await request("/api/admin/session", {
    method: "POST",
    body: JSON.stringify({ identifier: adminName, password: "password123" }),
  });
  const cookie = (session.response.headers.get("set-cookie") ?? "").split(";")[0];
  const csrf = session.body.csrfToken;
  const adminHeaders = { cookie, "x-csrf-token": csrf };
  assert(session.response.status === 200 && cookie && csrf, "后台登录失败");
  console.log("✓ admin 注册并登录后台");

  const created = await request("/api/admin/users", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ username: userName, email: `${userName}@example.com`, role: "user" }),
  });
  assert(created.response.status === 201, `创建用户失败：${JSON.stringify(created.body)}`);
  const userId = created.body.user.id;
  const tempPassword = created.body.tempPassword;
  assert(tempPassword && created.body.user.mustChangePassword === true, "未返回临时密码/改密标记");
  console.log(`✓ 新增用户 id=${userId} tempPassword=${tempPassword.slice(0, 6)}…`);

  const tempLogin = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: userName, password: tempPassword }),
  });
  assert(
    tempLogin.response.status === 200 && tempLogin.body.mustChangePassword === true,
    "临时密码登录未要求改密",
  );
  const tempToken = tempLogin.body.token;
  console.log("✓ 临时密码登录，mustChangePassword=true");

  const changed = await request("/api/auth/password", {
    method: "POST",
    headers: { authorization: `Bearer ${tempToken}` },
    body: JSON.stringify({ currentPassword: tempPassword, newPassword: "newpassword123" }),
  });
  assert(changed.response.status === 200, "改密失败");
  const normalLogin = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: userName, password: "newpassword123" }),
  });
  assert(
    normalLogin.response.status === 200 && normalLogin.body.mustChangePassword === false,
    "改密后登录异常",
  );
  const oldToken = normalLogin.body.token;
  console.log("✓ 改密完成，正常登录");

  const forced = await request(`/api/admin/users/${userId}/force-logout`, {
    method: "POST",
    headers: adminHeaders,
  });
  assert(forced.response.status === 200, "强制下线失败");
  const afterForce = await request("/api/words", {
    headers: { authorization: `Bearer ${oldToken}` },
  });
  assert(afterForce.response.status === 401, "旧 token 未失效");
  console.log("✓ 强制下线后旧 token 返回 401");

  const edited = await request(`/api/admin/users/${userId}`, {
    method: "PATCH",
    headers: adminHeaders,
    body: JSON.stringify({ email: newEmail, remark: "smoke remark" }),
  });
  assert(edited.response.status === 200 && edited.body.email === newEmail, "编辑邮箱失败");
  console.log("✓ 编辑邮箱与备注");

  const group = await request("/api/admin/groups", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ name: `um_group_${suffix}`, description: "smoke" }),
  });
  const bulk = await request("/api/admin/users/bulk", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ userIds: [userId], action: "setGroup", groupId: group.body.id }),
  });
  assert(bulk.response.status === 200 && bulk.body.updated === 1, "批量改分组失败");
  console.log("✓ 批量改分组");

  const removed = await request(`/api/admin/users/${userId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert(removed.response.status === 200, "软删除失败");
  const deletedLogin = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: userName, password: "newpassword123" }),
  });
  assert(deletedLogin.response.status === 403, "软删除用户仍可登录");
  console.log("✓ 软删除后登录 403");

  const defaultList = await request(
    `/api/admin/users?q=${encodeURIComponent(userName)}&page=1&size=20`,
    { headers: { cookie } },
  );
  assert(defaultList.body.total === 0, "默认列表仍包含软删除用户");
  const deletedList = await request(
    `/api/admin/users?q=${encodeURIComponent(userName)}&includeDeleted=true&page=1&size=20`,
    { headers: { cookie } },
  );
  assert(deletedList.body.total === 1, "筛选已删除后看不到用户");
  console.log("✓ 默认列表隐藏、includeDeleted=true 可见");

  const csvResponse = await fetch(
    `${base}/api/admin/users/export?q=${encodeURIComponent(userName)}&includeDeleted=true`,
    { headers: { cookie } },
  );
  const csv = await csvResponse.text();
  assert(csvResponse.status === 200, "CSV 导出失败");
  assert(csv.includes("ID,用户名,邮箱"), "CSV 表头不正确");
  assert(csv.includes(userName) && csv.includes(newEmail), "CSV 缺少用户字段");
  assert(!csv.includes("newpassword123") && !csv.includes("api_key"), "CSV 含敏感字段");
  console.log("✓ CSV 导出字段正确且不含密码/Key");

  console.log("\n用户管理 HTTP 全链路通过。");
}

main().catch((error) => {
  console.error(`\n✗ 用户管理冒烟失败：${error.message}`);
  process.exit(1);
});