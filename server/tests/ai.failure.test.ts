import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { openDatabase } from "../src/db/database";
import { FakeDefinitionProvider, testConfig } from "./helpers";

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe("AI 失败处理", () => {
  it("AI 失败时返回 502、不落库，稍后重试可以成功", async () => {
    const provider = new FakeDefinitionProvider();
    provider.failing = true;

    app = await buildApp({
      config: testConfig(),
      definitionProvider: provider,
      database: openDatabase(":memory:"),
    });

    const register = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "erin", email: "erin@example.com", password: "password123" },
    });
    const headers = { authorization: `Bearer ${register.json().token}` };

    const failed = await app.inject({
      method: "POST",
      url: "/api/words",
      headers,
      payload: { word: "elusive" },
    });
    expect(failed.statusCode).toBe(502);
    expect(failed.json().error.code).toBe("AI_UPSTREAM_ERROR");
    expect(failed.json().error.message).toContain("模拟 AI 上游故障");

    const afterFailure = await app.inject({ method: "GET", url: "/api/words", headers });
    expect(afterFailure.json().total).toBe(0);

    provider.failing = false;
    const retried = await app.inject({
      method: "POST",
      url: "/api/words",
      headers,
      payload: { word: "elusive" },
    });
    expect(retried.statusCode).toBe(201);
    expect(retried.json().word.word).toBe("elusive");
    expect(provider.calls).toEqual(["elusive", "elusive"]);
  });
});