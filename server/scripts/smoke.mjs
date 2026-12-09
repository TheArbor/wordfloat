#!/usr/bin/env node
/**
 * 端到端冒烟脚本：注册 → 登录 → 加词 → 重复加词 → 列表 → 详情 → 删除。
 * 需要服务端已启动，且 AI 指向 mock（或真实 Key）。
 *
 *   BASE_URL=http://127.0.0.1:3000 node server/scripts/smoke.mjs
 */
const baseUrl = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const suffix = Date.now().toString(36);
const username = `smoke_${suffix}`;
const email = `${username}@example.com`;
const password = "password123";

function log(step, detail) {
  console.log(`✓ ${step}${detail ? `: ${detail}` : ""}`);
}

async function request(path, options = {}) {
  const headers = {
    ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    ...(options.headers ?? {}),
  };
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  console.log(`WordFloat 冒烟测试：${baseUrl}\n`);

  let health = await request("/api/health");
  for (let attempt = 0; attempt < 20 && health.status !== 200; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    health = await request("/api/health");
  }
  assert(health.status === 200 && health.body.status === "ok", "健康检查失败");
  log("健康检查", health.body.service);

  const register = await request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, email, password }),
  });
  assert(register.status === 201 && register.body.token, `注册失败：${JSON.stringify(register.body)}`);
  log("注册", `${username} / ${email}`);

  const login = await request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: email, password }),
  });
  assert(login.status === 200 && login.body.token, "登录失败");
  const token = login.body.token;
  const auth = { authorization: `Bearer ${token}` };
  log("登录", `user id=${login.body.user.id}`);

  let statsBefore = null;
  const mockBase = (process.env.MOCK_AI_BASE_URL ?? "http://127.0.0.1:4010").replace(/\/+$/, "");
  if (process.env.CHECK_AI_STATS === "1") {
    const response = await fetch(`${mockBase}/__stats`);
    statsBefore = (await response.json()).calls;
  }

  const added = await request("/api/words", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ word: "Serendipity" }),
  });
  assert(added.status === 201 && added.body.created === true, "加词失败");
  const wordId = added.body.word.id;
  log("加词", `id=${wordId}, meanings=${added.body.word.meanings.length}`);

  const duplicate = await request("/api/words", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ word: "serendipity" }),
  });
  assert(
    duplicate.status === 200 && duplicate.body.created === false && duplicate.body.word.id === wordId,
    "重复加词未返回已有记录",
  );
  log("重复加词", "命中已有记录，未新建");

  if (process.env.CHECK_AI_STATS === "1") {
    const response = await fetch(`${mockBase}/__stats`);
    const statsBody = await response.json();
    const delta = statsBody.calls - statsBefore;
    assert(delta === 1, `重复加词不应调用 AI，实际新增调用 ${delta} 次`);
    log("AI 调用次数", `新增 ${delta} 次（重复加词未调用）`);
  }

  const list = await request("/api/words?q=seren&page=1&size=10", { headers: auth });
  assert(list.status === 200 && list.body.total === 1, "列表查询失败");
  assert(list.body.items[0].id === wordId, "列表内容不正确");
  log("列表", `total=${list.body.total}, brief=${list.body.items[0].brief}`);

  const detail = await request(`/api/words/${wordId}`, { headers: auth });
  assert(detail.status === 200 && detail.body.examples.length > 0, "详情查询失败");
  log("详情", `phonetic=${detail.body.phonetic}`);

  const removed = await request(`/api/words/${wordId}`, { method: "DELETE", headers: auth });
  assert(removed.status === 200 && removed.body.deleted === true, "删除失败");
  log("删除", `id=${wordId}`);

  const afterDelete = await request("/api/words", { headers: auth });
  assert(afterDelete.body.total === 0, "删除后列表不为空");
  log("删除后列表", `total=${afterDelete.body.total}`);

  console.log("\n全部冒烟步骤通过。");
}

main().catch((error) => {
  console.error(`\n✗ 冒烟测试失败：${error.message}`);
  process.exit(1);
});