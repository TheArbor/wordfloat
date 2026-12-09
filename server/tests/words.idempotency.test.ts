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

async function createLoggedInApp(): Promise<{
  server: FastifyInstance;
  provider: FakeDefinitionProvider;
  token: string;
}> {
  const provider = new FakeDefinitionProvider();
  app = await buildApp({
    config: testConfig(),
    definitionProvider: provider,
    database: openDatabase(":memory:"),
  });
  const register = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { username: "carol", email: "carol@example.com", password: "password123" },
  });
  return { server: app, provider, token: register.json().token };
}

describe("单词入库幂等", () => {
  it("同一用户重复添加不重复调用 AI，并返回同一条记录", async () => {
    const { server, provider, token } = await createLoggedInApp();
    const headers = { authorization: `Bearer ${token}` };

    const first = await server.inject({
      method: "POST",
      url: "/api/words",
      headers,
      payload: { word: "Serendipity" },
    });
    expect(first.statusCode).toBe(201);
    expect(first.json().created).toBe(true);
    const firstId = first.json().word.id;

    const second = await server.inject({
      method: "POST",
      url: "/api/words",
      headers,
      payload: { word: "  serendipity  " },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json().created).toBe(false);
    expect(second.json().word.id).toBe(firstId);

    expect(provider.calls).toEqual(["serendipity"]);
  });

  it("列表、详情、搜索、删除全链路可用", async () => {
    const { server, token } = await createLoggedInApp();
    const headers = { authorization: `Bearer ${token}` };

    const created = await server.inject({
      method: "POST",
      url: "/api/words",
      headers,
      payload: { word: "resilient" },
    });
    const id = created.json().word.id;

    const list = await server.inject({ method: "GET", url: "/api/words", headers });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({ total: 1, page: 1, size: 20 });
    expect(list.json().items[0]).toMatchObject({ id, word: "resilient" });
    expect(list.json().items[0].brief).toContain("resilient");

    const search = await server.inject({
      method: "GET",
      url: "/api/words?q=resi",
      headers,
    });
    expect(search.json().total).toBe(1);

    const emptySearch = await server.inject({
      method: "GET",
      url: "/api/words?q=xyz",
      headers,
    });
    expect(emptySearch.json().total).toBe(0);

    const detail = await server.inject({ method: "GET", url: `/api/words/${id}`, headers });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().meanings.length).toBeGreaterThan(0);

    const removed = await server.inject({
      method: "DELETE",
      url: `/api/words/${id}`,
      headers,
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toEqual({ deleted: true, id });

    expect(
      (await server.inject({ method: "GET", url: `/api/words/${id}`, headers })).statusCode,
    ).toBe(404);
    expect(
      (await server.inject({ method: "DELETE", url: `/api/words/${id}`, headers })).statusCode,
    ).toBe(404);
  });

  it("一个用户看不到另一个用户的单词", async () => {
    const { server, token } = await createLoggedInApp();
    const created = await server.inject({
      method: "POST",
      url: "/api/words",
      headers: { authorization: `Bearer ${token}` },
      payload: { word: "private" },
    });
    const id = created.json().word.id;

    const other = await server.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "dave", email: "dave@example.com", password: "password123" },
    });
    const otherHeaders = { authorization: `Bearer ${other.json().token}` };

    expect(
      (await server.inject({ method: "GET", url: `/api/words/${id}`, headers: otherHeaders }))
        .statusCode,
    ).toBe(404);
    expect(
      (await server.inject({ method: "GET", url: "/api/words", headers: otherHeaders })).json().total,
    ).toBe(0);
  });
});