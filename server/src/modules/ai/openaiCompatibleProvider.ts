import { wordDefinitionSchema, type WordDefinition } from "@wordfloat/contracts";
import { errorMessage } from "../../lib/errors";
import { DefinitionProviderError, type DefinitionProvider } from "./definitionProvider";
import { buildDefinitionMessages } from "./prompt";

export interface OpenAICompatibleProviderOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** 便于测试注入；生产使用全局 fetch */
  fetchImpl?: typeof fetch;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
}

/**
 * 通用 OpenAI Chat Completions 适配器。
 * 不包含任何供应商专属分支：只要服务兼容 /chat/completions 即可使用。
 */
export class OpenAICompatibleProvider implements DefinitionProvider {
  readonly name = "openai-compatible";

  constructor(private readonly options: OpenAICompatibleProviderOptions) {}

  async generate(word: string, signal?: AbortSignal): Promise<WordDefinition> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    const onAbort = (): void => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      const response = await fetchImpl(`${this.options.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({
          model: this.options.model,
          temperature: 0.2,
          messages: buildDefinitionMessages(word),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        const snippet = body.slice(0, 200);
        throw new DefinitionProviderError(
          `AI 服务返回 HTTP ${response.status}${snippet ? `：${snippet}` : ""}`,
        );
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = extractContent(payload);
      const parsed = parseJsonObject(content);
      const definition = wordDefinitionSchema.safeParse(parsed);
      if (!definition.success) {
        throw new DefinitionProviderError("AI 返回的释义结构不符合约定");
      }
      return definition.data;
    } catch (error) {
      if (error instanceof DefinitionProviderError) throw error;
      if (isAbortError(error)) {
        throw new DefinitionProviderError(`AI 请求超时（${this.options.timeoutMs}ms）`);
      }
      throw new DefinitionProviderError(`调用 AI 服务失败：${errorMessage(error)}`);
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
    }
  }
}

function extractContent(payload: ChatCompletionResponse): string {
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === "string" && content.trim()) {
    return content;
  }
  // 少数兼容实现把内容拆成 [{ type: "text", text: "..." }]，做通用兼容。
  if (Array.isArray(content)) {
    const text = content
      .map((part) =>
        typeof part === "object" && part !== null && "text" in part
          ? String((part as { text: unknown }).text)
          : "",
      )
      .join("");
    if (text.trim()) return text;
  }
  throw new DefinitionProviderError("AI 响应中没有文本内容");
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

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}