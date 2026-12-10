import type {
  AcceptAiConsentRequest,
  AdminCreateAiModelRequest,
  AdminUpdateAiModelRequest,
  AdminUpdateUserProviderRequest,
  AiConsentResponse,
  AiModel,
  AiModelsResponse,
  AiProvider,
  AiProviderListResponse,
  AiSettingsResponse,
  CreateAiProviderRequest,
  GroupModelsResponse,
  ImportAiModelsResponse,
  TestAiProviderResponse,
  UpdateAiProviderRequest,
  UpdateAiSettingsRequest,
  UpdateGroupModelsRequest,
} from "@wordfloat/contracts";
import { AppError } from "../../lib/errors";
import type { GroupRepository } from "../admin/groupRepository";
import type {
  AiCatalogRepository,
  AiModelRecord,
  AiModelWithProvider,
  AiProviderRecord,
  AiProviderWithModels,
} from "./aiCatalogRepository";
import type { CredentialCipher } from "./credentialCipher";
import { keyHintFor } from "./credentialCipher";

export const AI_CONSENT_KIND = "third_party_provider";
export const AI_CONSENT_VERSION = "2026-12-10-v1";
export const AI_CONSENT_TEXT = `WordFloat 第三方模型供应商免责声明

1. 你在设置中添加自己的模型供应商时，API Key 会由本服务使用 AES-256-GCM 加密保存，
   仅用于代表你向该供应商发起模型请求。
2. 你的单词、学习材料、翻译和批改内容会发送给你选择的第三方供应商。请确认你了解并接受
   该供应商的数据处理、隐私和计费规则。
3. 供应商的可用性、响应质量、价格和数据处理行为由供应商负责，本服务不做担保。
4. 你应妥善保管 API Key，并自行承担因 Key 泄露或第三方调用产生的费用与风险。
5. 你可以随时停用或删除自配供应商；删除后本服务不再使用该 Key 发起请求。

继续即表示你已阅读、理解并同意以上条款。`;

export interface AiConsentOptions {
  kind: string;
  version: string;
  text: string;
}

export interface AiCatalogServiceOptions {
  repository: AiCatalogRepository;
  groups: GroupRepository;
  cipher: CredentialCipher;
  now?: () => Date;
  consent?: AiConsentOptions;
}

/**
 * AI 配置业务层：用户供应商、模型、默认设置、免责声明；管理员平台配置与分组授权。
 * Key 只在此层解密并在调用上游时使用，任何 DTO 都不包含明文或密文。
 */
export class AiCatalogService {
  private readonly now: () => Date;
  private readonly consent: AiConsentOptions;

  constructor(private readonly options: AiCatalogServiceOptions) {
    this.now = options.now ?? (() => new Date());
    this.consent = options.consent ?? {
      kind: AI_CONSENT_KIND,
      version: AI_CONSENT_VERSION,
      text: AI_CONSENT_TEXT,
    };
  }

  getConsent(userId: number): AiConsentResponse {
    const record = this.options.repository.getConsent(
      userId,
      this.consent.kind,
      this.consent.version,
    );
    return {
      version: this.consent.version,
      text: this.consent.text,
      accepted: Boolean(record),
      acceptedAt: record?.acceptedAt ?? null,
    };
  }

  acceptConsent(userId: number, input: AcceptAiConsentRequest, ip: string | null): AiConsentResponse {
    if (input.version !== this.consent.version) {
      throw new AppError(400, "VALIDATION_ERROR", "免责声明版本已更新，请重新阅读");
    }
    this.options.repository.recordConsent(
      userId,
      this.consent.kind,
      this.consent.version,
      ip,
    );
    return this.getConsent(userId);
  }

  listUserProviders(userId: number): AiProviderListResponse {
    const availableIds = new Set(
      this.options.repository.listAvailableModels(userId).map((model) => model.id),
    );
    const providers = this.options.repository
      .listProvidersForUser(userId)
      .map((provider) => {
        if (provider.ownerUserId === userId) return this.toProviderDto(provider);
        const models = provider.models.filter((model) => availableIds.has(model.id));
        return models.length > 0
          ? this.toProviderDto({ ...provider, models })
          : null;
      })
      .filter((provider): provider is AiProvider => provider !== null);
    return { items: providers };
  }

  createUserProvider(userId: number, input: CreateAiProviderRequest): AiProvider {
    this.requireConsent(userId);
    const baseUrl = normalizeBaseUrl(input.baseUrl);
    const keyHint = keyHintFor(input.apiKey);
    const provider = this.options.repository.createProvider({
      ownerUserId: userId,
      name: input.name,
      protocol: "openai-compatible",
      baseUrl,
      apiKeyCipher: this.options.cipher.encrypt(input.apiKey),
      keyHint,
      status: "enabled",
      createdAt: this.now().toISOString(),
    });
    const seen = new Set<string>();
    for (const item of input.models) {
      if (seen.has(item.modelKey)) continue;
      seen.add(item.modelKey);
      this.options.repository.createModel({
        providerId: provider.id,
        modelKey: item.modelKey,
        displayName: item.displayName ?? item.modelKey,
        contextWindow: item.contextWindow ?? null,
        enabled: true,
        capabilities: item.capabilities ?? [],
        isPlatformDefault: false,
        createdAt: this.now().toISOString(),
      });
    }
    return this.toProviderDto(this.withModels(provider));
  }

  updateUserProvider(
    userId: number,
    providerId: number,
    input: UpdateAiProviderRequest,
  ): AiProvider {
    const provider = this.requireOwnedProvider(userId, providerId);
    const patch: Parameters<AiCatalogRepository["updateProvider"]>[1] = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.baseUrl !== undefined) patch.baseUrl = normalizeBaseUrl(input.baseUrl);
    if (input.status !== undefined) patch.status = input.status;
    if (input.apiKey !== undefined) {
      patch.apiKeyCipher = this.options.cipher.encrypt(input.apiKey);
      patch.keyHint = keyHintFor(input.apiKey);
    }
    const updated = this.options.repository.updateProvider(provider.id, patch);
    return this.toProviderDto(this.withModels(updated));
  }

  deleteUserProvider(userId: number, providerId: number): { deleted: true; id: number } {
    const provider = this.requireOwnedProvider(userId, providerId);
    this.options.repository.deleteProvider(provider.id);
    return { deleted: true, id: provider.id };
  }

  async testUserProvider(
    userId: number,
    providerId: number,
    modelId?: number,
  ): Promise<TestAiProviderResponse> {
    const provider = this.requireOwnedProvider(userId, providerId);
    const models = this.options.repository.listModelsByProvider(provider.id);
    const model = modelId
      ? models.find((item) => item.id === modelId)
      : models.find((item) => item.enabled);
    if (!model) {
      throw new AppError(400, "AI_MODEL_NOT_FOUND", "该供应商还没有可用模型，请先导入或添加模型");
    }
    if (!model.enabled) {
      throw new AppError(400, "AI_MODEL_NOT_FOUND", "该模型已停用");
    }

    const started = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(`${provider.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.options.cipher.decrypt(provider.apiKeyCipher)}`,
        },
        body: JSON.stringify({
          model: model.modelKey,
          messages: [{ role: "user", content: "Reply with: ok" }],
          max_tokens: 4,
          temperature: 0,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          ok: false,
          message: `连接失败：上游返回 HTTP ${response.status}`,
          latencyMs: Date.now() - started,
        };
      }
      return { ok: true, message: "连接成功", latencyMs: Date.now() - started };
    } catch (error) {
      const message =
        error instanceof Error && error.name === "AbortError"
          ? "连接超时"
          : "无法连接供应商接口";
      return { ok: false, message: `连接失败：${message}`, latencyMs: Date.now() - started };
    } finally {
      clearTimeout(timeout);
    }
  }

  async importModels(userId: number, providerId: number): Promise<ImportAiModelsResponse> {
    const provider = this.requireOwnedProvider(userId, providerId);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    let payload: unknown;
    try {
      const response = await fetch(`${provider.baseUrl.replace(/\/+$/, "")}/models`, {
        headers: {
          authorization: `Bearer ${this.options.cipher.decrypt(provider.apiKeyCipher)}`,
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new AppError(
          502,
          "AI_IMPORT_UNSUPPORTED",
          `供应商不支持 /models 导入（HTTP ${response.status}），请手动填写模型名`,
        );
      }
      payload = await response.json();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        502,
        "AI_IMPORT_UNSUPPORTED",
        "无法从供应商导入模型，请手动填写模型名",
      );
    } finally {
      clearTimeout(timeout);
    }

    const entries = Array.isArray((payload as { data?: unknown })?.data)
      ? ((payload as { data: unknown[] }).data)
      : [];
    const existing = new Set(
      this.options.repository.listModelsByProvider(provider.id).map((model) => model.modelKey),
    );
    const imported: AiModel[] = [];
    let skipped = 0;
    for (const entry of entries) {
      const modelKey =
        typeof entry === "string"
          ? entry
          : typeof entry === "object" && entry !== null && "id" in entry
            ? String((entry as { id: unknown }).id)
            : "";
      if (!modelKey) {
        skipped += 1;
        continue;
      }
      if (existing.has(modelKey)) {
        skipped += 1;
        continue;
      }
      existing.add(modelKey);
      imported.push(
        this.toModelDto(
          this.options.repository.createModel({
            providerId: provider.id,
            modelKey,
            displayName: modelKey,
            contextWindow: null,
            enabled: true,
            capabilities: [],
            isPlatformDefault: false,
            createdAt: this.now().toISOString(),
          }),
        ),
      );
    }
    if (imported.length === 0 && skipped === 0) {
      throw new AppError(502, "AI_IMPORT_UNSUPPORTED", "供应商 /models 没有返回模型");
    }
    return { imported, skipped };
  }

  listUserModels(userId: number): AiModelsResponse {
    const defaultModelId = this.options.repository.getUserDefaultModelId(userId);
    return {
      items: this.options.repository.listAvailableModels(userId).map((model) => ({
        ...this.toModelDto(model),
        providerName: model.provider.name,
        providerScope: model.provider.ownerUserId === null ? "platform" : "self",
        isUserDefault: model.id === defaultModelId,
      })),
    };
  }

  updateSettings(userId: number, input: UpdateAiSettingsRequest): AiSettingsResponse {
    if (input.defaultModelId !== null) {
      if (!this.options.repository.isModelAvailableForUser(userId, input.defaultModelId)) {
        throw new AppError(403, "AI_FORBIDDEN", "不能选择不可用的模型");
      }
    }
    this.options.repository.setUserDefaultModel(userId, input.defaultModelId);
    return { defaultModelId: input.defaultModelId };
  }

  /* ------------------------------ admin ------------------------------ */

  adminListProviders(): AiProviderListResponse {
    return {
      items: this.options.repository
        .listProvidersWithModels(null)
        .map((provider) => this.toProviderDto(provider)),
    };
  }

  adminCreateProvider(input: CreateAiProviderRequest): AiProvider {
    const provider = this.options.repository.createProvider({
      ownerUserId: null,
      name: input.name,
      protocol: "openai-compatible",
      baseUrl: normalizeBaseUrl(input.baseUrl),
      apiKeyCipher: this.options.cipher.encrypt(input.apiKey),
      keyHint: keyHintFor(input.apiKey),
      status: "enabled",
      createdAt: this.now().toISOString(),
    });
    const seen = new Set<string>();
    for (const item of input.models) {
      if (seen.has(item.modelKey)) continue;
      seen.add(item.modelKey);
      this.options.repository.createModel({
        providerId: provider.id,
        modelKey: item.modelKey,
        displayName: item.displayName ?? item.modelKey,
        contextWindow: item.contextWindow ?? null,
        enabled: true,
        capabilities: item.capabilities ?? [],
        isPlatformDefault: false,
        createdAt: this.now().toISOString(),
      });
    }
    return this.toProviderDto(this.withModels(provider));
  }

  adminUpdateProvider(providerId: number, input: UpdateAiProviderRequest): AiProvider {
    const provider = this.options.repository.getProvider(providerId);
    if (!provider || provider.ownerUserId !== null) {
      throw new AppError(404, "AI_PROVIDER_NOT_FOUND", "平台供应商不存在");
    }
    const patch: Parameters<AiCatalogRepository["updateProvider"]>[1] = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.baseUrl !== undefined) patch.baseUrl = normalizeBaseUrl(input.baseUrl);
    if (input.status !== undefined) patch.status = input.status;
    if (input.apiKey !== undefined) {
      patch.apiKeyCipher = this.options.cipher.encrypt(input.apiKey);
      patch.keyHint = keyHintFor(input.apiKey);
    }
    const updated = this.options.repository.updateProvider(provider.id, patch);
    return this.toProviderDto(this.withModels(updated));
  }

  adminDeleteProvider(providerId: number): { deleted: true; id: number } {
    const provider = this.options.repository.getProvider(providerId);
    if (!provider || provider.ownerUserId !== null) {
      throw new AppError(404, "AI_PROVIDER_NOT_FOUND", "平台供应商不存在");
    }
    this.options.repository.deleteProvider(provider.id);
    return { deleted: true, id: provider.id };
  }

  adminListModels(): AiModel[] {
    return this.options.repository.listPlatformModels().map((model) => this.toModelDto(model));
  }

  adminCreateModel(input: AdminCreateAiModelRequest): AiModel {
    const provider = this.options.repository.getProvider(input.providerId);
    if (!provider || provider.ownerUserId !== null) {
      throw new AppError(404, "AI_PROVIDER_NOT_FOUND", "平台供应商不存在");
    }
    const model = this.options.repository.createModel({
      providerId: input.providerId,
      modelKey: input.modelKey,
      displayName: input.displayName ?? input.modelKey,
      contextWindow: input.contextWindow ?? null,
      enabled: input.enabled ?? true,
      capabilities: input.capabilities ?? [],
      isPlatformDefault: false,
      createdAt: this.now().toISOString(),
    });
    if (input.isPlatformDefault) this.options.repository.setPlatformDefault(model.id);
    return this.toModelDto(this.options.repository.getModelWithProvider(model.id)!);
  }

  adminUpdateModel(modelId: number, input: AdminUpdateAiModelRequest): AiModel {
    const model = this.options.repository.getModelWithProvider(modelId);
    if (!model || model.provider.ownerUserId !== null) {
      throw new AppError(404, "AI_MODEL_NOT_FOUND", "平台模型不存在");
    }
    const patch: Parameters<AiCatalogRepository["updateModel"]>[1] = {};
    if (input.displayName !== undefined) patch.displayName = input.displayName;
    if (input.contextWindow !== undefined) patch.contextWindow = input.contextWindow;
    if (input.enabled !== undefined) patch.enabled = input.enabled;
    if (input.capabilities !== undefined) patch.capabilities = input.capabilities;
    if (input.isPlatformDefault !== undefined) patch.isPlatformDefault = false;
    this.options.repository.updateModel(modelId, patch);
    if (input.isPlatformDefault) this.options.repository.setPlatformDefault(modelId);
    return this.toModelDto(this.options.repository.getModelWithProvider(modelId)!);
  }

  adminDeleteModel(modelId: number): { deleted: true; id: number } {
    const model = this.options.repository.getModelWithProvider(modelId);
    if (!model || model.provider.ownerUserId !== null) {
      throw new AppError(404, "AI_MODEL_NOT_FOUND", "平台模型不存在");
    }
    this.options.repository.deleteModel(modelId);
    return { deleted: true, id: modelId };
  }

  adminListUserProviders() {
    return {
      items: this.options.repository.listUserProviders().map((provider) => ({
        ...this.toProviderDto(provider),
        ownerUsername: provider.ownerUsername,
        ownerEmail: provider.ownerEmail,
      })),
    };
  }

  adminSetUserProviderStatus(providerId: number, input: AdminUpdateUserProviderRequest) {
    const provider = this.options.repository.getProvider(providerId);
    if (!provider || provider.ownerUserId === null) {
      throw new AppError(404, "AI_PROVIDER_NOT_FOUND", "用户供应商不存在");
    }
    const updated = this.options.repository.updateProvider(provider.id, {
      status: input.status,
    });
    return this.toProviderDto(this.withModels(updated));
  }

  adminGetGroupModels(groupId: number): GroupModelsResponse {
    if (!this.options.groups.get(groupId)) {
      throw new AppError(404, "GROUP_NOT_FOUND", "分组不存在");
    }
    return { modelIds: this.options.repository.getGroupModelIds(groupId) };
  }

  adminSetGroupModels(groupId: number, input: UpdateGroupModelsRequest): GroupModelsResponse {
    if (!this.options.groups.get(groupId)) {
      throw new AppError(404, "GROUP_NOT_FOUND", "分组不存在");
    }
    const unique = [...new Set(input.modelIds)];
    for (const modelId of unique) {
      const model = this.options.repository.getModelWithProvider(modelId);
      if (!model || model.provider.ownerUserId !== null) {
        throw new AppError(400, "AI_MODEL_NOT_FOUND", `模型 ${modelId} 不是平台模型`);
      }
    }
    this.options.repository.replaceGroupModels(groupId, unique);
    return { modelIds: unique };
  }

  private requireConsent(userId: number): void {
    const record = this.options.repository.getConsent(
      userId,
      this.consent.kind,
      this.consent.version,
    );
    if (!record) {
      throw new AppError(400, "AI_CONSENT_REQUIRED", "请先阅读并同意第三方供应商免责声明");
    }
  }

  private requireOwnedProvider(userId: number, providerId: number): AiProviderRecord {
    const provider = this.options.repository.getProvider(providerId);
    if (!provider) throw new AppError(404, "AI_PROVIDER_NOT_FOUND", "供应商不存在");
    if (provider.ownerUserId !== userId) {
      throw new AppError(403, "AI_FORBIDDEN", "只能操作自己的供应商");
    }
    return provider;
  }

  private withModels(provider: AiProviderRecord): AiProviderWithModels {
    return {
      ...provider,
      models: this.options.repository.listModelsByProvider(provider.id),
    };
  }

  private toProviderDto(provider: AiProviderWithModels): AiProvider {
    return {
      id: provider.id,
      ownerUserId: provider.ownerUserId,
      scope: provider.ownerUserId === null ? "platform" : "self",
      name: provider.name,
      protocol: provider.protocol,
      baseUrl: provider.baseUrl,
      status: provider.status,
      keyHint: provider.keyHint,
      createdAt: provider.createdAt,
      models: provider.models.map((model) => this.toModelDto(model)),
    };
  }

  private toModelDto(model: AiModelRecord | AiModelWithProvider): AiModel {
    return {
      id: model.id,
      providerId: model.providerId,
      modelKey: model.modelKey,
      displayName: model.displayName,
      contextWindow: model.contextWindow,
      enabled: model.enabled,
      capabilities: model.capabilities,
      isPlatformDefault: model.isPlatformDefault,
      createdAt: model.createdAt,
    };
  }
}

function normalizeBaseUrl(value: string): string {
  const url = new URL(value.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AppError(400, "VALIDATION_ERROR", "供应商地址必须是 http:// 或 https://");
  }
  return url.toString().replace(/\/+$/, "");
}