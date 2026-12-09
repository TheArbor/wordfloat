import type { AiConfig } from "../../config";
import type { DefinitionProvider } from "./definitionProvider";
import { OpenAICompatibleProvider } from "./openaiCompatibleProvider";

/**
 * Provider 工厂。未来接入其他协议时，在这里按配置构造不同适配器，
 * 业务层无需任何改动。
 */
export function createDefinitionProvider(ai: AiConfig): DefinitionProvider {
  return new OpenAICompatibleProvider({
    baseUrl: ai.baseUrl,
    apiKey: ai.apiKey,
    model: ai.model,
    timeoutMs: ai.timeoutMs,
  });
}