import type { AppConfig } from "../../config";
import type { AiCatalogRepository } from "./aiCatalogRepository";
import type { CredentialCipher } from "./credentialCipher";
import { keyHintFor } from "./credentialCipher";

export interface AiBootstrapResult {
  created: boolean;
  providerId: number | null;
  modelId: number | null;
}

/**
 * providers 表为空时，用现有 AI_* 环境变量建立平台引导供应商与默认模型。
 * 之后所有业务调用都通过 providers/models 解析，不再直接读 AI_*。
 */
export function bootstrapAiFromEnv(
  repository: AiCatalogRepository,
  cipher: CredentialCipher,
  config: AppConfig,
): AiBootstrapResult {
  if (repository.countProviders() > 0) {
    return { created: false, providerId: null, modelId: null };
  }
  // Key 为空或仍是示例占位符时不建引导供应商：此时模型应在管理后台配置，
  // 否则会用占位 Key 建出一个调用必然失败的供应商。
  const key = config.ai.apiKey.trim();
  if (!config.ai.baseUrl || !key || key === "sk-your-key" || !config.ai.model) {
    return { created: false, providerId: null, modelId: null };
  }

  const now = new Date().toISOString();
  const provider = repository.createProvider({
    ownerUserId: null,
    name: "环境变量引导供应商",
    protocol: "openai-compatible",
    baseUrl: config.ai.baseUrl.replace(/\/+$/, ""),
    apiKeyCipher: cipher.encrypt(config.ai.apiKey),
    keyHint: keyHintFor(config.ai.apiKey),
    status: "enabled",
    createdAt: now,
  });
  const model = repository.createModel({
    providerId: provider.id,
    modelKey: config.ai.model,
    displayName: config.ai.model,
    contextWindow: null,
    enabled: true,
    capabilities: [],
    isPlatformDefault: false,
    createdAt: now,
  });
  repository.setPlatformDefault(model.id);
  return { created: true, providerId: provider.id, modelId: model.id };
}