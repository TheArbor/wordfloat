#!/usr/bin/env node
/**
 * 本地 OpenAI 兼容 Mock 服务，用于在没有任何真实模型 Key 的情况下验证完整链路。
 *
 *   node server/scripts/mock-ai-server.mjs
 *
 * 启动后把服务端环境变量设置为：
 *   AI_BASE_URL=http://127.0.0.1:4010/v1
 *   AI_API_KEY=mock
 *   AI_MODEL=mock-model
 *
 * 额外提供 GET /__stats 返回调用次数，便于验证「重复添加不重复调用 AI」。
 * 请求中单词为 zzfail 时返回 500，用于验证失败处理。
 */
import http from "node:http";

const port = Number(process.env.MOCK_AI_PORT ?? 4010);
let callCount = 0;

function buildDefinition(word) {
  return {
    word,
    phonetic: `/${word}/`,
    meanings: [
      { partOfSpeech: "n.", translation: `（mock）${word} 的名词释义` },
      { partOfSpeech: "v.", translation: `（mock）${word} 的动词释义` },
    ],
    examples: [
      { en: `This is a mock example for ${word}.`, zh: `这是 ${word} 的 mock 例句。` },
    ],
    mnemonic: `mock 记忆提示：${word}`,
  };
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
  });
  res.end(text);
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/__stats") {
    sendJson(res, 200, { calls: callCount });
    return;
  }

  if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
    sendJson(res, 404, { error: { message: "not found" } });
    return;
  }

  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => {
    callCount += 1;
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: { message: "invalid json" } });
      return;
    }

    const messages = Array.isArray(body.messages) ? body.messages : [];
    const userMessage = [...messages].reverse().find((message) => message.role === "user");
    const word = String(userMessage?.content ?? "unknown").trim().toLowerCase();

    if (word === "zzfail" || word.includes("__fail")) {
      sendJson(res, 500, { error: { message: "mock upstream failure" } });
      return;
    }

    const definition = buildDefinition(word);
    sendJson(res, 200, {
      id: `chatcmpl-mock-${callCount}`,
      object: "chat.completion",
      model: body.model ?? "mock-model",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: JSON.stringify(definition) },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    });
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[mock-ai] 已启动：http://127.0.0.1:${port}/v1（统计接口 /__stats）`);
});