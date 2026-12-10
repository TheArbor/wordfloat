import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { openDatabase, type DatabaseConnection } from "../src/db/database";
import { AesGcmCredentialCipher } from "../src/modules/aiConfig/credentialCipher";
import { SqliteAiCatalogRepository } from "../src/modules/aiConfig/aiCatalogRepository";
import { ModelResolver } from "../src/modules/aiConfig/modelResolver";
import { SqliteGroupRepository } from "../src/modules/admin/groupRepository";
import { AppError } from "../src/lib/errors";
import { FakeDefinitionProvider, testConfig } from "./helpers";

const KEY = Buffer.alloc(32, 7);
const cipher = new AesGcmCredentialCipher(KEY);

let runningApps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(runningApps.map((app) => app.close()));
  runningApps = [];
});

interface Fixture {
  app: FastifyInstance;
  db: DatabaseConnection;
  aiRepo: SqliteAiCatalogRepository;
  groupRepo: SqliteGroupRepository;
  memberToken: string;
  memberId: number;
  platformProviderId: number;
  platformModelId: number;
  groupId: number;
}

async function setup(): Promise<Fixture> {
  const db = openDatabase(":memory:");
  const app = await buildApp({
    config: testConfig(),
    database: db,
    definitionProvider: new FakeDefinitionProvider(),
    bootstrapAiFromEnv: false,
  });
  runningApps.push(app);

  const register = async (username: string) => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: {
        username,
        email: `${username}@example.com`,
        password: "password123",
      },
    });
    return response.json();
  };
  await register("ai_admin");
  const member = await register("ai_member");

  const aiRepo = new SqliteAiCatalogRepository(db);
  const groupRepo = new SqliteGroupRepository(db);
  const group = groupRepo.create("AI Group", "", new Date().toISOString());
  const platformProvider = aiRepo.createProvider({
    ownerUserId: null,
    name: "Platform Provider",
    protocol: "openai-compatible",
    baseUrl: "https://platform.example/v1",
    apiKeyCipher: cipher.encrypt("sk-platform-secret-1234"),
    keyHint: "sk-…1234",
    status: "enabled",
    createdAt: new Date().toISOString(),
  });
  const platformModel = aiRepo.createModel({
    providerId: platformProvider.id,
    modelKey: "platform-model",
    displayName: "Platform Model",
    contextWindow: 8192,
    enabled: true,
    capabilities: ["chat"],
    isPlatformDefault: false,
    createdAt: new Date().toISOString(),
  });
  aiRepo.setPlatformDefault(platformModel.id);
  aiRepo.replaceGroupModels(group.id, [platformModel.id]);

  return {
    app,
    db,
    aiRepo,
    groupRepo,
    memberToken: member.token,
    memberId: member.user.id,
    platformProviderId: platformProvider.id,
    platformModelId: platformModel.id,
    groupId: group.id,
  };
}

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

describe("AI 供应商/模型配置", () => {
  it("Key 加密入库，接口只返回 keyHint，不返回明文", async () => {
    const { app, aiRepo, memberToken } = await setup();

    const consent = await app.inject({
      method: "POST",
      url: "/api/ai/consent",
      headers: auth(memberToken),
      payload: { version: "2026-12-10-v1", accepted: true },
    });
    expect(consent.statusCode).toBe(200);

    const created = await app.inject({
      method: "POST",
      url: "/api/ai/providers",
      headers: auth(memberToken),
      payload: {
        name: "My Provider",
        baseUrl: "https://self.example/v1",
        apiKey: "sk-self-secret-abcd",
        models: [{ modelKey: "self-model", displayName: "Self Model" }],
      },
    });
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body.keyHint).toBe("sk-…abcd");
    expect(JSON.stringify(body)).not.toContain("sk-self-secret-abcd");
    expect(JSON.stringify(body)).not.toContain("api_key_cipher");

    const stored = aiRepo.getProvider(body.id);
    expect(stored?.apiKeyCipher).not.toContain("sk-self-secret-abcd");
    expect(cipher.decrypt(stored!.apiKeyCipher)).toBe("sk-self-secret-abcd");

    const list = await app.inject({
      method: "GET",
      url: "/api/ai/providers",
      headers: auth(memberToken),
    });
    expect(JSON.stringify(list.json())).not.toContain("sk-self-secret-abcd");
  });

  it("未同意免责声明不能添加供应商；非本人不能修改他人供应商", async () => {
    const { app, memberToken } = await setup();

    const blocked = await app.inject({
      method: "POST",
      url: "/api/ai/providers",
      headers: auth(memberToken),
      payload: {
        name: "No Consent",
        baseUrl: "https://no-consent.example/v1",
        apiKey: "sk-no-consent",
        models: [{ modelKey: "m" }],
      },
    });
    expect(blocked.statusCode).toBe(400);
    expect(blocked.json().error.code).toBe("AI_CONSENT_REQUIRED");

    await app.inject({
      method: "POST",
      url: "/api/ai/consent",
      headers: auth(memberToken),
      payload: { version: "2026-12-10-v1", accepted: true },
    });
    const created = await app.inject({
      method: "POST",
      url: "/api/ai/providers",
      headers: auth(memberToken),
      payload: {
        name: "Owned",
        baseUrl: "https://owned.example/v1",
        apiKey: "sk-owned-key",
        models: [{ modelKey: "m" }],
      },
    });
    const providerId = created.json().id as number;

    const other = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: {
        username: "ai_other",
        email: "ai_other@example.com",
        password: "password123",
      },
    });
    const otherToken = other.json().token as string;

    const forbidden = await app.inject({
      method: "PATCH",
      url: `/api/ai/providers/${providerId}`,
      headers: auth(otherToken),
      payload: { name: "Hijacked" },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json().error.code).toBe("AI_FORBIDDEN");
  });

  it("分组授权生效；默认自配优先，否则回落平台默认，全部不可用则明确报错", async () => {
    const {
      app,
      db,
      aiRepo,
      memberToken,
      memberId,
      groupId,
      platformProviderId,
      platformModelId,
    } = await setup();

    const before = await app.inject({
      method: "GET",
      url: "/api/ai/models",
      headers: auth(memberToken),
    });
    expect(before.json().items).toHaveLength(0);

    const deniedDefault = await app.inject({
      method: "PATCH",
      url: "/api/ai/settings",
      headers: auth(memberToken),
      payload: { defaultModelId: platformModelId },
    });
    expect(deniedDefault.statusCode).toBe(403);

    db.prepare("UPDATE users SET group_id = ? WHERE id = ?").run(groupId, memberId);

    const afterGroup = await app.inject({
      method: "GET",
      url: "/api/ai/models",
      headers: auth(memberToken),
    });
    expect(afterGroup.json().items).toHaveLength(1);
    expect(afterGroup.json().items[0]).toMatchObject({
      id: platformModelId,
      providerScope: "platform",
      providerName: "Platform Provider",
    });

    const setPlatformDefault = await app.inject({
      method: "PATCH",
      url: "/api/ai/settings",
      headers: auth(memberToken),
      payload: { defaultModelId: platformModelId },
    });
    expect(setPlatformDefault.statusCode).toBe(200);

    let resolved = new ModelResolver(aiRepo, cipher).resolveForUser(memberId);
    expect(resolved.modelId).toBe(platformModelId);

    await app.inject({
      method: "POST",
      url: "/api/ai/consent",
      headers: auth(memberToken),
      payload: { version: "2026-12-10-v1", accepted: true },
    });
    const own = await app.inject({
      method: "POST",
      url: "/api/ai/providers",
      headers: auth(memberToken),
      payload: {
        name: "Self Provider",
        baseUrl: "https://self.example/v1",
        apiKey: "sk-self-key",
        models: [{ modelKey: "self-model" }],
      },
    });
    const ownModelId = own.json().models[0].id as number;
    const ownProviderId = own.json().id as number;

    await app.inject({
      method: "PATCH",
      url: "/api/ai/settings",
      headers: auth(memberToken),
      payload: { defaultModelId: ownModelId },
    });
    resolved = new ModelResolver(aiRepo, cipher).resolveForUser(memberId);
    expect(resolved.modelId).toBe(ownModelId);
    expect(resolved.providerId).toBe(ownProviderId);

    await app.inject({
      method: "PATCH",
      url: `/api/ai/providers/${ownProviderId}`,
      headers: auth(memberToken),
      payload: { status: "disabled" },
    });
    resolved = new ModelResolver(aiRepo, cipher).resolveForUser(memberId);
    expect(resolved.modelId).toBe(platformModelId);

    // 平台也不可用时明确报错，而不是回退 mock 或其他模型
    aiRepo.updateProvider(platformProviderId, { status: "disabled" });
    expect(() => new ModelResolver(aiRepo, cipher).resolveForUser(memberId)).toThrowError(
      AppError,
    );
    try {
      new ModelResolver(aiRepo, cipher).resolveForUser(memberId);
    } catch (error) {
      expect((error as AppError).code).toBe("AI_MODEL_NOT_CONFIGURED");
    }
  });
});