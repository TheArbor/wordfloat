import { wordDefinitionSchema, type WordDefinition } from "@wordfloat/contracts";
import type { ModelResolver } from "../aiConfig/modelResolver";
import { OpenAICompatibleChatClient, type ChatClient } from "./chatClient";
import { DefinitionProviderError, type DefinitionProvider } from "./definitionProvider";
import { buildDefinitionMessages } from "./prompt";

export interface OpenAICompatibleProviderOptions {
  resolver: ModelResolver;
  timeoutMs: number;
  /** 便于测试注入；生产使用全局 fetch */
  fetchImpl?: typeof fetch;
}

/**
 * 通用 OpenAI Chat Completions 释义适配器。
 * 每次调用先经 ModelResolver 解析用户当前可用模型，再发请求；
 * 不含任何供应商专属分支。
 */
export class OpenAICompatibleProvider implements DefinitionProvider {
  readonly name = "openai-compatible";

  constructor(private readonly options: OpenAICompatibleProviderOptions) {}

  async generate(userId: number, word: string, _signal?: AbortSignal): Promise<WordDefinition> {
    const model = this.options.resolver.resolveForUser(userId);
    const chat: ChatClient = new OpenAICompatibleChatClient(
      {
        baseUrl: model.baseUrl,
        apiKey: model.apiKey,
        model: model.modelKey,
        timeoutMs: this.options.timeoutMs,
      },
      this.options.timeoutMs,
      this.options.fetchImpl,
    );

    let content: string;
    try {
      content = await chat.complete(buildDefinitionMessages(word), this.options.timeoutMs);
    } catch (error) {
      throw new DefinitionProviderError(
        error instanceof Error ? error.message : "AI 服务调用失败",
      );
    }

    const parsed = parseJsonObject(content);
    const definition = wordDefinitionSchema.safeParse(parsed);
    if (!definition.success) {
      throw new DefinitionProviderError("AI 返回的释义结构不符合约定");
    }
    return definition.data;
  }
}

/** 从模型输出中提取 JSON 对象，容忍 ```json 代码块等常见包裹。 */
export function parseJsonObject(content: string): unknown {
  const cleaned = content
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new DefinitionProviderError("AI 未返回 JSON 对象");
  }
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new DefinitionProviderError("AI 返回的 JSON 无法解析");
  }
}