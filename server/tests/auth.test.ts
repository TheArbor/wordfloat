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

async function createApp(): Promise<FastifyInstance> {
  app = await buildApp({
    config: testConfig(),
    definitionProvider: new FakeDefinitionProvider(),
    database: openDatabase(":memory:"),
  });
  return app;
}

describe("鉴权", () => {
  it("注册成功后可用用户名或邮箱登录", async () => {
    const server = await createApp();

    const register = await server.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "alice", email: "alice@example.com", password: "password123" },
    });
    expect(register.statusCode).toBe(201);
    const registered = register.json();
    expect(registered.token).toBeTypeOf("string");
    expect(registered.user).toMatchObject({ username: "alice", email: "alice@example.com" });

    for (const identifier of ["alice", "alice@example.com", "ALICE@example.com"]) {
      const login = await server.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { identifier, password: "password123" },
      });
      expect(login.statusCode).toBe(200);
      expect(login.json().user.id).toBe(registered.user.id);
    }
  });

  it("重复注册返回 409，错误密码返回 401", async () => {
    const server = await createApp();
    const payload = { username: "bob", email: "bob@example.com", password: "password123" };

    expect(
      (await server.inject({ method: "POST", url: "/api/auth/register", payload })).statusCode,
    ).toBe(201);

    const duplicate = await server.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "bob2", email: "bob@example.com", password: "password123" },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe("AUTH_CONFLICT");

    const wrongPassword = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { identifier: "bob", password: "wrong-password" },
    });
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongPassword.json().error.code).toBe("AUTH_INVALID");
  });

  it("受保护接口缺少或伪造 token 时返回 401", async () => {
    const server = await createApp();

    const missing = await server.inject({ method: "GET", url: "/api/words" });
    expect(missing.statusCode).toBe(401);
    expect(missing.json().error.code).toBe("AUTH_REQUIRED");

    const forged = await server.inject({
      method: "GET",
      url: "/api/words",
      headers: { authorization: "Bearer not-a-real-token" },
    });
    expect(forged.statusCode).toBe(401);
    expect(forged.json().error.code).toBe("AUTH_INVALID");
  });
});