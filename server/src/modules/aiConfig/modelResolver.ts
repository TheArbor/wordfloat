import type { AdminUserAiConfig, AiProtocol } from "@wordfloat/contracts";
import { AppError } from "../../lib/errors";
import type { CredentialCipher } from "./credentialCipher";
import { CredentialError } from "./credentialCipher";
import type { AiCatalogRepository, AiModelWithProvider } from "./aiCatalogRepository";

export interface ResolvedModel {
  providerId: number;
  providerName: string;
  protocol: AiProtocol;
  baseUrl: string;
  apiKey: string;
  modelId: number;
  modelKey: string;
  displayName: string;
}

/**
 * 唯一的模型解析入口。
 *
 * 1. 用户默认模型：self provider 下 enabled 的模型可用；平台模型需分组授权；
 * 2. 没有可用默认时，回落到分组授权的平台模型（平台默认优先，否则第一个）；
 * 3. 都没有 → 明确业务错误，绝不回退 mock 或别的模型。
 */
export class ModelResolver {
  constructor(
    private readonly repository: AiCatalogRepository,
    private readonly cipher: CredentialCipher,
  ) {}

  resolveForUser(userId: number): ResolvedModel {
    const model = this.selectForUser(userId);
    if (!model) {
      throw new AppError(
        409,
        "AI_MODEL_NOT_CONFIGURED",
        "未配置可用模型，请到设置 → AI 中添加供应商或选择平台模型",
      );
    }
    return this.toResolved(model);
  }

  /** 用户详情用：只返回名称/掩码，不解密 Key、不抛未配置错误。 */
  describeForUser(userId: number): AdminUserAiConfig | null {
    const model = this.selectForUser(userId);
    if (!model) return null;
    return {
      source: model.provider.ownerUserId === null ? "platform" : "self",
      providerName: model.provider.name,
      modelKey: model.modelKey,
      displayName: model.displayName,
      keyHint: model.provider.keyHint,
    };
  }

  private selectForUser(userId: number): AiModelWithProvider | null {
    const defaultModelId = this.repository.getUserDefaultModelId(userId);
    if (defaultModelId !== null) {
      const model = this.repository.getModelWithProvider(defaultModelId);
      if (model && this.isUsableForUser(userId, model)) {
        return model;
      }
    }
    const platformModels = this.repository.listAuthorizedPlatformModels(userId);
    return platformModels[0] ?? null;
  }

  private isUsableForUser(userId: number, model: AiModelWithProvider): boolean {
    if (!model.enabled || model.provider.status !== "enabled") return false;
    if (model.provider.ownerUserId === userId) return true;
    if (model.provider.ownerUserId === null) {
      return this.repository.isModelAvailableForUser(userId, model.id);
    }
    return false;
  }

  private toResolved(model: AiModelWithProvider): ResolvedModel {
    let apiKey: string;
    try {
      apiKey = this.cipher.decrypt(model.provider.apiKeyCipher);
    } catch (error) {
      if (error instanceof CredentialError) {
        throw new AppError(
          500,
          "AI_KEY_UNAVAILABLE",
          "供应商凭据不可用，请在设置中重新保存 API Key",
        );
      }
      throw error;
    }
    return {
      providerId: model.provider.id,
      providerName: model.provider.name,
      protocol: model.provider.protocol,
      baseUrl: model.provider.baseUrl,
      apiKey,
      modelId: model.id,
      modelKey: model.modelKey,
      displayName: model.displayName,
    };
  }
}