import type {
  AiModel,
  AiProtocol,
  AiProviderStatus,
} from "@wordfloat/contracts";
import type { DatabaseConnection } from "../../db/database";

export interface AiProviderRecord {
  id: number;
  ownerUserId: number | null;
  name: string;
  protocol: AiProtocol;
  baseUrl: string;
  apiKeyCipher: string;
  keyHint: string;
  status: AiProviderStatus;
  createdAt: string;
}

export interface AiModelRecord {
  id: number;
  providerId: number;
  modelKey: string;
  displayName: string;
  contextWindow: number | null;
  enabled: boolean;
  capabilities: string[];
  isPlatformDefault: boolean;
  createdAt: string;
}

export interface AiProviderWithModels extends AiProviderRecord {
  models: AiModelRecord[];
}

export interface AiModelWithProvider extends AiModelRecord {
  provider: AiProviderRecord;
}

export interface UserProviderRecord extends AiProviderWithModels {
  ownerUsername: string | null;
  ownerEmail: string | null;
}

export interface CreateProviderInput {
  ownerUserId: number | null;
  name: string;
  protocol: AiProtocol;
  baseUrl: string;
  apiKeyCipher: string;
  keyHint: string;
  status: AiProviderStatus;
  createdAt: string;
}

export interface CreateModelInput {
  providerId: number;
  modelKey: string;
  displayName: string;
  contextWindow: number | null;
  enabled: boolean;
  capabilities: string[];
  isPlatformDefault: boolean;
  createdAt: string;
}

export interface AiCatalogRepository {
  countProviders(): number;
  listProvidersWithModels(ownerUserId: number | null): AiProviderWithModels[];
  listProvidersForUser(userId: number): AiProviderWithModels[];
  listUserProviders(): UserProviderRecord[];
  getProvider(providerId: number): AiProviderRecord | null;
  createProvider(input: CreateProviderInput): AiProviderRecord;
  updateProvider(providerId: number, patch: Partial<Omit<CreateProviderInput, "ownerUserId" | "createdAt">>): AiProviderRecord;
  deleteProvider(providerId: number): boolean;

  listModelsByProvider(providerId: number): AiModelRecord[];
  listPlatformModels(): AiModelWithProvider[];
  getModelWithProvider(modelId: number): AiModelWithProvider | null;
  createModel(input: CreateModelInput): AiModelRecord;
  updateModel(
    modelId: number,
    patch: Partial<Omit<CreateModelInput, "providerId" | "modelKey" | "createdAt">>,
  ): AiModelRecord;
  deleteModel(modelId: number): boolean;
  setPlatformDefault(modelId: number): void;

  getUserDefaultModelId(userId: number): number | null;
  setUserDefaultModel(userId: number, modelId: number | null): void;
  listAuthorizedPlatformModels(userId: number): AiModelWithProvider[];
  listAvailableModels(userId: number): AiModelWithProvider[];
  isModelAvailableForUser(userId: number, modelId: number): boolean;

  getGroupModelIds(groupId: number): number[];
  replaceGroupModels(groupId: number, modelIds: number[]): void;

  getConsent(userId: number, kind: string, version: string): { acceptedAt: string } | null;
  recordConsent(userId: number, kind: string, version: string, ip: string | null): void;
}

interface ProviderRow {
  id: number;
  owner_user_id: number | null;
  name: string;
  protocol: AiProtocol;
  base_url: string;
  api_key_cipher: string;
  key_hint: string;
  status: AiProviderStatus;
  created_at: string;
}

interface ModelRow {
  id: number;
  provider_id: number;
  model_key: string;
  display_name: string;
  context_window: number | null;
  enabled: number;
  capabilities_json: string;
  is_platform_default: number;
  created_at: string;
}

interface UserProviderRow extends ProviderRow {
  owner_username: string | null;
  owner_email: string | null;
}

function toProvider(row: ProviderRow): AiProviderRecord {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    name: row.name,
    protocol: row.protocol,
    baseUrl: row.base_url,
    apiKeyCipher: row.api_key_cipher,
    keyHint: row.key_hint,
    status: row.status,
    createdAt: row.created_at,
  };
}

function toModel(row: ModelRow): AiModelRecord {
  let capabilities: string[] = [];
  try {
    const parsed = JSON.parse(row.capabilities_json) as unknown;
    if (Array.isArray(parsed)) capabilities = parsed.filter((item): item is string => typeof item === "string");
  } catch {
    capabilities = [];
  }
  return {
    id: row.id,
    providerId: row.provider_id,
    modelKey: row.model_key,
    displayName: row.display_name,
    contextWindow: row.context_window,
    enabled: row.enabled === 1,
    capabilities,
    isPlatformDefault: row.is_platform_default === 1,
    createdAt: row.created_at,
  };
}

export class SqliteAiCatalogRepository implements AiCatalogRepository {
  constructor(private readonly db: DatabaseConnection) {}

  countProviders(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM providers").get() as {
      count: number;
    };
    return row.count;
  }

  listProvidersWithModels(ownerUserId: number | null): AiProviderWithModels[] {
    const rows = (
      ownerUserId === null
        ? this.db
            .prepare("SELECT * FROM providers WHERE owner_user_id IS NULL ORDER BY id ASC")
            .all()
        : this.db
            .prepare("SELECT * FROM providers WHERE owner_user_id = ? ORDER BY id ASC")
            .all(ownerUserId)
    ) as ProviderRow[];
    return rows.map((row) => this.withModels(toProvider(row)));
  }

  listProvidersForUser(userId: number): AiProviderWithModels[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM providers
         WHERE owner_user_id IS NULL OR owner_user_id = ?
         ORDER BY owner_user_id IS NULL DESC, id ASC`,
      )
      .all(userId) as ProviderRow[];
    return rows.map((row) => this.withModels(toProvider(row)));
  }

  listUserProviders(): UserProviderRecord[] {
    const rows = this.db
      .prepare(
        `SELECT p.*, u.username AS owner_username, u.email AS owner_email
         FROM providers p
         LEFT JOIN users u ON u.id = p.owner_user_id
         WHERE p.owner_user_id IS NOT NULL
         ORDER BY p.id DESC`,
      )
      .all() as UserProviderRow[];
    return rows.map((row) => ({
      ...this.withModels(toProvider(row)),
      ownerUsername: row.owner_username,
      ownerEmail: row.owner_email,
    }));
  }

  getProvider(providerId: number): AiProviderRecord | null {
    const row = this.db
      .prepare("SELECT * FROM providers WHERE id = ?")
      .get(providerId) as ProviderRow | undefined;
    return row ? toProvider(row) : null;
  }

  createProvider(input: CreateProviderInput): AiProviderRecord {
    const result = this.db
      .prepare(
        `INSERT INTO providers
           (owner_user_id, name, protocol, base_url, api_key_cipher, key_hint, status, created_at)
         VALUES
           (@ownerUserId, @name, @protocol, @baseUrl, @apiKeyCipher, @keyHint, @status, @createdAt)`,
      )
      .run(input);
    const created = this.getProvider(Number(result.lastInsertRowid));
    if (!created) throw new Error("供应商写入后未找到记录");
    return created;
  }

  updateProvider(
    providerId: number,
    patch: Partial<Omit<CreateProviderInput, "ownerUserId" | "createdAt">>,
  ): AiProviderRecord {
    const sets: string[] = [];
    const params: Record<string, unknown> = { providerId };
    if (patch.name !== undefined) {
      sets.push("name = @name");
      params.name = patch.name;
    }
    if (patch.protocol !== undefined) {
      sets.push("protocol = @protocol");
      params.protocol = patch.protocol;
    }
    if (patch.baseUrl !== undefined) {
      sets.push("base_url = @baseUrl");
      params.baseUrl = patch.baseUrl;
    }
    if (patch.apiKeyCipher !== undefined) {
      sets.push("api_key_cipher = @apiKeyCipher");
      params.apiKeyCipher = patch.apiKeyCipher;
    }
    if (patch.keyHint !== undefined) {
      sets.push("key_hint = @keyHint");
      params.keyHint = patch.keyHint;
    }
    if (patch.status !== undefined) {
      sets.push("status = @status");
      params.status = patch.status;
    }
    if (sets.length > 0) {
      this.db
        .prepare(`UPDATE providers SET ${sets.join(", ")} WHERE id = @providerId`)
        .run(params);
    }
    const updated = this.getProvider(providerId);
    if (!updated) throw new Error("供应商更新后未找到记录");
    return updated;
  }

  deleteProvider(providerId: number): boolean {
    return this.db.prepare("DELETE FROM providers WHERE id = ?").run(providerId).changes > 0;
  }

  listModelsByProvider(providerId: number): AiModelRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM models WHERE provider_id = ? ORDER BY id ASC")
      .all(providerId) as ModelRow[];
    return rows.map(toModel);
  }

  listPlatformModels(): AiModelWithProvider[] {
    const rows = this.db
      .prepare(
        `SELECT m.*, p.id AS p_id, p.owner_user_id, p.name AS p_name, p.protocol,
                p.base_url, p.api_key_cipher, p.key_hint, p.status, p.created_at AS p_created_at
         FROM models m
         JOIN providers p ON p.id = m.provider_id
         WHERE p.owner_user_id IS NULL
         ORDER BY m.id ASC`,
      )
      .all() as Array<ModelRow & ProviderRow & { p_id: number; p_name: string; p_created_at: string }>;
    return rows.map((row) => ({
      ...toModel(row),
      provider: toProvider({
        id: row.p_id,
        owner_user_id: row.owner_user_id,
        name: row.p_name,
        protocol: row.protocol,
        base_url: row.base_url,
        api_key_cipher: row.api_key_cipher,
        key_hint: row.key_hint,
        status: row.status,
        created_at: row.p_created_at,
      }),
    }));
  }

  getModelWithProvider(modelId: number): AiModelWithProvider | null {
    const row = this.db
      .prepare(
        `SELECT m.*, p.id AS p_id, p.owner_user_id, p.name AS p_name, p.protocol,
                p.base_url, p.api_key_cipher, p.key_hint, p.status, p.created_at AS p_created_at
         FROM models m
         JOIN providers p ON p.id = m.provider_id
         WHERE m.id = ?`,
      )
      .get(modelId) as
      | (ModelRow & ProviderRow & { p_id: number; p_name: string; p_created_at: string })
      | undefined;
    if (!row) return null;
    return {
      ...toModel(row),
      provider: toProvider({
        id: row.p_id,
        owner_user_id: row.owner_user_id,
        name: row.p_name,
        protocol: row.protocol,
        base_url: row.base_url,
        api_key_cipher: row.api_key_cipher,
        key_hint: row.key_hint,
        status: row.status,
        created_at: row.p_created_at,
      }),
    };
  }

  createModel(input: CreateModelInput): AiModelRecord {
    const result = this.db
      .prepare(
        `INSERT INTO models
           (provider_id, model_key, display_name, context_window, enabled,
            capabilities_json, is_platform_default, created_at)
         VALUES
           (@providerId, @modelKey, @displayName, @contextWindow, @enabled,
            @capabilitiesJson, @isPlatformDefault, @createdAt)`,
      )
      .run({
        ...input,
        enabled: input.enabled ? 1 : 0,
        isPlatformDefault: input.isPlatformDefault ? 1 : 0,
        capabilitiesJson: JSON.stringify(input.capabilities),
      });
    const row = this.db
      .prepare("SELECT * FROM models WHERE id = ?")
      .get(Number(result.lastInsertRowid)) as ModelRow | undefined;
    if (!row) throw new Error("模型写入后未找到记录");
    return toModel(row);
  }

  updateModel(
    modelId: number,
    patch: Partial<Omit<CreateModelInput, "providerId" | "modelKey" | "createdAt">>,
  ): AiModelRecord {
    const sets: string[] = [];
    const params: Record<string, unknown> = { modelId };
    if (patch.displayName !== undefined) {
      sets.push("display_name = @displayName");
      params.displayName = patch.displayName;
    }
    if (patch.contextWindow !== undefined) {
      sets.push("context_window = @contextWindow");
      params.contextWindow = patch.contextWindow;
    }
    if (patch.enabled !== undefined) {
      sets.push("enabled = @enabled");
      params.enabled = patch.enabled ? 1 : 0;
    }
    if (patch.capabilities !== undefined) {
      sets.push("capabilities_json = @capabilitiesJson");
      params.capabilitiesJson = JSON.stringify(patch.capabilities);
    }
    if (patch.isPlatformDefault !== undefined) {
      sets.push("is_platform_default = @isPlatformDefault");
      params.isPlatformDefault = patch.isPlatformDefault ? 1 : 0;
    }
    if (sets.length > 0) {
      this.db.prepare(`UPDATE models SET ${sets.join(", ")} WHERE id = @modelId`).run(params);
    }
    const row = this.db.prepare("SELECT * FROM models WHERE id = ?").get(modelId) as
      | ModelRow
      | undefined;
    if (!row) throw new Error("模型更新后未找到记录");
    return toModel(row);
  }

  deleteModel(modelId: number): boolean {
    return this.db.prepare("DELETE FROM models WHERE id = ?").run(modelId).changes > 0;
  }

  setPlatformDefault(modelId: number): void {
    const run = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE models SET is_platform_default = 0
           WHERE provider_id IN (SELECT id FROM providers WHERE owner_user_id IS NULL)`,
        )
        .run();
      this.db
        .prepare(
          `UPDATE models SET is_platform_default = 1
           WHERE id = ? AND provider_id IN (SELECT id FROM providers WHERE owner_user_id IS NULL)`,
        )
        .run(modelId);
    });
    run();
  }

  getUserDefaultModelId(userId: number): number | null {
    const row = this.db
      .prepare("SELECT default_model_id FROM user_ai_settings WHERE user_id = ?")
      .get(userId) as { default_model_id: number | null } | undefined;
    return row?.default_model_id ?? null;
  }

  setUserDefaultModel(userId: number, modelId: number | null): void {
    this.db
      .prepare(
        `INSERT INTO user_ai_settings (user_id, default_model_id)
         VALUES (?, ?)
         ON CONFLICT(user_id) DO UPDATE SET default_model_id = excluded.default_model_id`,
      )
      .run(userId, modelId);
  }

  listAuthorizedPlatformModels(userId: number): AiModelWithProvider[] {
    const rows = this.db
      .prepare(
        `SELECT m.*, p.id AS p_id, p.owner_user_id, p.name AS p_name, p.protocol,
                p.base_url, p.api_key_cipher, p.key_hint, p.status, p.created_at AS p_created_at
         FROM users u
         JOIN group_model_access gma ON gma.group_id = u.group_id
         JOIN models m ON m.id = gma.model_id
         JOIN providers p ON p.id = m.provider_id
         WHERE u.id = ? AND u.group_id IS NOT NULL
           AND m.enabled = 1 AND p.status = 'enabled' AND p.owner_user_id IS NULL
         ORDER BY m.is_platform_default DESC, m.id ASC`,
      )
      .all(userId) as Array<ModelRow & ProviderRow & { p_id: number; p_name: string; p_created_at: string }>;
    return rows.map((row) => ({
      ...toModel(row),
      provider: toProvider({
        id: row.p_id,
        owner_user_id: row.owner_user_id,
        name: row.p_name,
        protocol: row.protocol,
        base_url: row.base_url,
        api_key_cipher: row.api_key_cipher,
        key_hint: row.key_hint,
        status: row.status,
        created_at: row.p_created_at,
      }),
    }));
  }

  listAvailableModels(userId: number): AiModelWithProvider[] {
    const ownRows = this.db
      .prepare(
        `SELECT m.*, p.id AS p_id, p.owner_user_id, p.name AS p_name, p.protocol,
                p.base_url, p.api_key_cipher, p.key_hint, p.status, p.created_at AS p_created_at
         FROM models m
         JOIN providers p ON p.id = m.provider_id
         WHERE p.owner_user_id = ? AND p.status = 'enabled' AND m.enabled = 1
         ORDER BY m.id ASC`,
      )
      .all(userId) as Array<ModelRow & ProviderRow & { p_id: number; p_name: string; p_created_at: string }>;
    const own = ownRows.map((row) => ({
      ...toModel(row),
      provider: toProvider({
        id: row.p_id,
        owner_user_id: row.owner_user_id,
        name: row.p_name,
        protocol: row.protocol,
        base_url: row.base_url,
        api_key_cipher: row.api_key_cipher,
        key_hint: row.key_hint,
        status: row.status,
        created_at: row.p_created_at,
      }),
    }));
    return [...own, ...this.listAuthorizedPlatformModels(userId)];
  }

  isModelAvailableForUser(userId: number, modelId: number): boolean {
    return this.listAvailableModels(userId).some((model) => model.id === modelId);
  }

  getGroupModelIds(groupId: number): number[] {
    const rows = this.db
      .prepare("SELECT model_id FROM group_model_access WHERE group_id = ? ORDER BY model_id")
      .all(groupId) as Array<{ model_id: number }>;
    return rows.map((row) => row.model_id);
  }

  replaceGroupModels(groupId: number, modelIds: number[]): void {
    const run = this.db.transaction(() => {
      this.db.prepare("DELETE FROM group_model_access WHERE group_id = ?").run(groupId);
      const insert = this.db.prepare(
        "INSERT INTO group_model_access (group_id, model_id) VALUES (?, ?)",
      );
      for (const modelId of modelIds) insert.run(groupId, modelId);
    });
    run();
  }

  getConsent(
    userId: number,
    kind: string,
    version: string,
  ): { acceptedAt: string } | null {
    const row = this.db
      .prepare(
        "SELECT accepted_at FROM consent_records WHERE user_id = ? AND kind = ? AND version = ?",
      )
      .get(userId, kind, version) as { accepted_at: string } | undefined;
    return row ? { acceptedAt: row.accepted_at } : null;
  }

  recordConsent(userId: number, kind: string, version: string, ip: string | null): void {
    this.db
      .prepare(
        `INSERT INTO consent_records (user_id, kind, version, accepted_at, ip)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, kind, version) DO UPDATE SET
           accepted_at = excluded.accepted_at,
           ip = excluded.ip`,
      )
      .run(userId, kind, version, new Date().toISOString(), ip);
  }

  private withModels(provider: AiProviderRecord): AiProviderWithModels {
    return { ...provider, models: this.listModelsByProvider(provider.id) };
  }
}

export function toAiModelDto(model: AiModelRecord): AiModel {
  return model;
}