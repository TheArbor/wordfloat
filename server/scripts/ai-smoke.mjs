#!/usr/bin/env node
/**
 * 模型/供应商 HTTP 全链路（需要空数据库 + 本地 mock OpenAI 兼容上游）：
 * admin 建平台供应商/模型 → 建分组授权 → 用户看到模型并设为默认 → 查词走平台模型
 * → 用户同意免责并添加自配供应商 → 切换默认 → 禁用自配回落到平台
 * → 禁用平台后查词返回明确错误。
 *
 *   node server/scripts/mock-ai-server.mjs
 *   PORT=3105 DATABASE_PATH=./data/ai-smoke.db AI_BASE_URL= AI_API_KEY= AI_MODEL= node server/dist/index.js
 *   BASE_URL=http://127.0.0.1:3105 MOCK_BASE_URL=http://127.0.0.1:4010 node server/scripts/ai-smoke.mjs
 */
const base = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const mockBase = (process.env.MOCK_BASE_URL ?? "http://127.0.0.1:4010").replace(/\/+$/, "");
const suffix = Date.now().toString(36);
const adminName = `ai_admin_${suffix}`;
const memberName = `ai_member_${suffix}`;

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
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      // 等待启动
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
  console.log(`WordFloat 模型配置冒烟：${base}\n`);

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
  assert(admin.response.status === 201 && member.response.status === 201, "注册失败");
  assert(admin.body.user.role === "admin", "第一个用户不是 admin（请用空数据库）");
  const adminToken = admin.body.token;
  const memberToken = member.body.token;
  console.log(`✓ 注册 admin=${adminName} member=${memberName}`);

  const session = await request("/api/admin/session", {
    method: "POST",
    body: JSON.stringify({ identifier: adminName, password: "password123" }),
  });
  const cookie = (session.response.headers.get("set-cookie") ?? "").split(";")[0];
  const csrf = session.body.csrfToken;
  assert(session.response.status === 200 && cookie && csrf, "后台登录失败");
  const adminHeaders = { cookie, "x-csrf-token": csrf };
  console.log("✓ 后台会话");

  const provider = await request("/api/admin/ai/providers", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      name: "Local Mock Platform",
      baseUrl: `${mockBase}/v1`,
      apiKey: "sk-platform-abcd",
      models: [{ modelKey: "mock-model", displayName: "Mock Model" }],
    }),
  });
  assert(provider.response.status === 201, `建平台供应商失败：${JSON.stringify(provider.body)}`);
  const platformProviderId = provider.body.id;
  const platformModelId = provider.body.models[0].id;
  assert(provider.body.keyHint === "sk-…abcd", "keyHint 不正确");
  console.log(`✓ 平台供应商 keyHint=${provider.body.keyHint} model=${platformModelId}`);

  const group = await request("/api/admin/groups", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ name: `ai_group_${suffix}`, description: "AI smoke" }),
  });
  const groupId = group.body.id;
  await request(`/api/admin/groups/${groupId}/models`, {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ modelIds: [platformModelId] }),
  });
  await request(`/api/admin/users/${member.body.user.id}`, {
    method: "PATCH",
    headers: adminHeaders,
    body: JSON.stringify({ groupId }),
  });
  console.log(`✓ 分组 ${groupId} 授权平台模型并分配用户`);

  const models = await request("/api/ai/models", {
    headers: { authorization: `Bearer ${memberToken}` },
  });
  assert(models.response.status === 200 && models.body.items.length === 1, "用户看不到平台模型");
  assert(models.body.items[0].providerScope === "platform", "模型 scope 不正确");
  console.log(`✓ 用户可见模型=${models.body.items[0].modelKey}`);

  const setDefault = await request("/api/ai/settings", {
    method: "PATCH",
    headers: { authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ defaultModelId: platformModelId }),
  });
  assert(setDefault.response.status === 200, "设置平台默认失败");
  const word1 = await request("/api/words", {
    method: "POST",
    headers: { authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ word: "resilient" }),
  });
  assert(word1.response.status === 201, `平台模型查词失败：${JSON.stringify(word1.body)}`);
  console.log("✓ 平台模型查词成功");

  const consent = await request("/api/ai/consent", {
    headers: { authorization: `Bearer ${memberToken}` },
  });
  assert(consent.response.status === 200 && consent.body.accepted === false, "免责声明初始状态不对");
  await request("/api/ai/consent", {
    method: "POST",
    headers: { authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ version: consent.body.version, accepted: true }),
  });
  const own = await request("/api/ai/providers", {
    method: "POST",
    headers: { authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({
      name: "My Local Mock",
      baseUrl: `${mockBase}/v1`,
      apiKey: "sk-self-wxyz",
      models: [{ modelKey: "mock-model-self", displayName: "Self Mock" }],
    }),
  });
  assert(own.response.status === 201, `添加自配供应商失败：${JSON.stringify(own.body)}`);
  const ownProviderId = own.body.id;
  const ownModelId = own.body.models[0].id;
  assert(own.body.keyHint === "sk-…wxyz", "自配 keyHint 不正确");
  console.log(`✓ 自配供应商 keyHint=${own.body.keyHint}`);

  await request("/api/ai/settings", {
    method: "PATCH",
    headers: { authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ defaultModelId: ownModelId }),
  });
  const word2 = await request("/api/words", {
    method: "POST",
    headers: { authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ word: "serendipity" }),
  });
  assert(word2.response.status === 201, "切换自配后查词失败");
  console.log("✓ 自配模型查词成功");

  const userProviders = await request("/api/admin/ai/user-providers", {
    headers: { cookie },
  });
  assert(
    userProviders.response.status === 200 &&
      userProviders.body.items.some((item) => item.id === ownProviderId),
    "管理员看不到用户供应商",
  );
  const adminDisableOwn = await request(`/api/admin/ai/user-providers/${ownProviderId}`, {
    method: "PATCH",
    headers: adminHeaders,
    body: JSON.stringify({ status: "disabled" }),
  });
  assert(adminDisableOwn.response.status === 200, "管理员禁用用户供应商失败");
  const word3 = await request("/api/words", {
    method: "POST",
    headers: { authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ word: "tenacious" }),
  });
  assert(word3.response.status === 201, "禁用自配后未回落到平台模型");
  console.log("✓ 管理员禁用自配后回落平台模型");

  await request(`/api/admin/ai/providers/${platformProviderId}`, {
    method: "PATCH",
    headers: adminHeaders,
    body: JSON.stringify({ status: "disabled" }),
  });
  const word4 = await request("/api/words", {
    method: "POST",
    headers: { authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ word: "meticulous" }),
  });
  assert(
    word4.response.status === 409 && word4.body.error?.code === "AI_MODEL_NOT_CONFIGURED",
    `全部禁用后未返回明确错误：${word4.response.status} ${JSON.stringify(word4.body)}`,
  );
  console.log(`✓ 全部禁用后查词返回 ${word4.response.status} ${word4.body.error.code}`);

  // 反向检查：禁用自配后 models 只有平台模型；全部禁用后为空
  const finalModels = await request("/api/ai/models", {
    headers: { authorization: `Bearer ${memberToken}` },
  });
  assert(finalModels.body.items.length === 0, "全部禁用后仍返回可用模型");
  console.log("✓ 全部禁用后可用模型为空");

  console.log("\n模型与供应商 HTTP 全链路通过。");
}

main().catch((error) => {
  console.error(`\n✗ 模型配置冒烟失败：${error.message}`);
  process.exit(1);
});