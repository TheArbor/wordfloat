#!/usr/bin/env node
/**
 * 管理后台 HTTP 全链路冒烟（需要空的、刚启动的服务端数据库）：
 * 注册两个用户 → 第一个是 admin → 后台 cookie 登录 → 用户列表 → 禁用第二个
 * → 被禁用登录失败 → 建分组并分配 → 审计日志。
 *
 *   DATABASE_PATH=./data/admin-smoke.db npm run dev -w @wordfloat/server
 *   BASE_URL=http://127.0.0.1:3000 node server/scripts/admin-smoke.mjs
 */
const base = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const suffix = Date.now().toString(36);
const adminName = `admin_${suffix}`;
const memberName = `member_${suffix}`;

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
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      // 服务可能还在启动
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("服务端未就绪");
}

async function main() {
  await waitHealth();
  console.log(`WordFloat 管理后台冒烟：${base}\n`);

  const adminPage = await fetch(`${base}/admin/`);
  const adminHtml = await adminPage.text();
  console.log(`✓ /admin/ ${adminPage.status} hasRoot=${adminHtml.includes('id="root"')}`);

  const admin = await request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      username: adminName,
      email: `${adminName}@example.com`,
      password: "password123",
    }),
  });
  const member = await request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      username: memberName,
      email: `${memberName}@example.com`,
      password: "password123",
    }),
  });
  if (admin.response.status !== 201 || member.response.status !== 201) {
    throw new Error(`注册失败：${JSON.stringify(admin.body)} / ${JSON.stringify(member.body)}`);
  }
  console.log(`✓ 注册 ${adminName}=${admin.body.user.role}, ${memberName}=${member.body.user.role}`);
  if (admin.body.user.role !== "admin") {
    throw new Error("第一个用户不是 admin（请使用空数据库）");
  }

  const session = await request("/api/admin/session", {
    method: "POST",
    body: JSON.stringify({ identifier: adminName, password: "password123" }),
  });
  const setCookie = session.response.headers.get("set-cookie") ?? "";
  const cookie = setCookie.split(";")[0];
  const csrf = session.body.csrfToken;
  if (session.response.status !== 200 || !cookie || !csrf) {
    throw new Error("后台登录失败");
  }
  console.log(`✓ 后台会话 cookie=${cookie.startsWith("wordfloat_admin=")} csrf=${Boolean(csrf)}`);

  const users = await request("/api/admin/users?page=1&size=20", { headers: { cookie } });
  console.log(`✓ 用户列表 total=${users.body.total}`);
  if (users.body.total !== 2) throw new Error("用户列表数量不正确");

  const disabled = await request(`/api/admin/users/${member.body.user.id}`, {
    method: "PATCH",
    headers: { cookie, "x-csrf-token": csrf },
    body: JSON.stringify({ status: "disabled" }),
  });
  console.log(`✓ 禁用用户 status=${disabled.body.status}`);
  if (disabled.body.status !== "disabled") throw new Error("禁用失败");

  const disabledLogin = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: memberName, password: "password123" }),
  });
  console.log(`✓ 被禁用登录 ${disabledLogin.response.status} ${disabledLogin.body.error?.code}`);
  if (disabledLogin.response.status !== 403) throw new Error("禁用用户仍可登录");

  const group = await request("/api/admin/groups", {
    method: "POST",
    headers: { cookie, "x-csrf-token": csrf },
    body: JSON.stringify({ name: `group_${suffix}`, description: "smoke group" }),
  });
  const assigned = await request(`/api/admin/users/${member.body.user.id}`, {
    method: "PATCH",
    headers: { cookie, "x-csrf-token": csrf },
    body: JSON.stringify({ groupId: group.body.id }),
  });
  console.log(`✓ 建分组 id=${group.body.id} 分配 groupId=${assigned.body.groupId}`);

  const audit = await request("/api/admin/audit?page=1&size=50", { headers: { cookie } });
  const actions = audit.body.items.map((item) => item.action);
  console.log(`✓ 审计日志 actions=${actions.join(",")}`);
  if (!actions.includes("user.status") || !actions.includes("user.group")) {
    throw new Error("审计日志缺少预期动作");
  }
  console.log("\n管理后台 HTTP 全链路通过。");
}

main().catch((error) => {
  console.error(`\n✗ 管理后台冒烟失败：${error.message}`);
  process.exit(1);
});