import type { ModelResolver } from "../aiConfig/modelResolver";
import type { DefinitionProvider } from "./definitionProvider";
import { OpenAICompatibleProvider } from "./openaiCompatibleProvider";

/**
 * Provider 工厂。未来接入其他协议时，在这里按配置构造不同适配器，
 * 业务层无需任何改动。
 */
export function createDefinitionProvider(
  resolver: ModelResolver,
  timeoutMs: number,
): DefinitionProvider {
  return new OpenAICompatibleProvider({
    resolver,
    timeoutMs,
  });
}