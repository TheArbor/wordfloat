import type { WordDefinition } from "@wordfloat/contracts";

/**
 * 释义生成能力契约。服务端只依赖该接口：
 * 业务逻辑不关心底层是 OpenAI、Claude 还是本地 mock，换供应商只需新增适配器。
 */
export interface DefinitionProvider {
  /** 用于日志与健康信息展示的适配器名称 */
  readonly name: string;
  /** 生成结构化英文释义；失败时抛出 DefinitionProviderError */
  generate(userId: number, word: string, signal?: AbortSignal): Promise<WordDefinition>;
}

/** AI 适配器错误：区分「供应商/网络问题」与业务错误，便于上层统一转成 502。 */
export class DefinitionProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DefinitionProviderError";
  }
}