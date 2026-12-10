import type { AiConfig } from "../../config";

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface ChatClient {
  readonly name: string;
  complete(messages: ChatMessage[], timeoutMs?: number): Promise<string>;
}

export class ChatClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatClientError";
  }
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
}

/**
 * 通用 OpenAI Chat Completions 客户端。学习材料的生成与批改共用它，
 * 业务层不认识任何供应商。
 */
export class OpenAICompatibleChatClient implements ChatClient {
  readonly name = "openai-compatible-chat";

  constructor(
    private readonly ai: AiConfig,
    private readonly defaultTimeoutMs: number,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async complete(messages: ChatMessage[], timeoutMs?: number): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      timeoutMs ?? this.defaultTimeoutMs,
    );

    try {
      const response = await this.fetchImpl(
        `${this.ai.baseUrl.replace(/\/+$/, "")}/chat/completions`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${this.ai.apiKey}`,
          },
          body: JSON.stringify({
            model: this.ai.model,
            temperature: 0.3,
            messages,
          }),
          signal: controller.signal,
        },
      );

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new ChatClientError(
          `AI 服务返回 HTTP ${response.status}${body ? `：${body.slice(0, 200)}` : ""}`,
        );
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content === "string" && content.trim()) return content;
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
      throw new ChatClientError("AI 响应中没有文本内容");
    } catch (error) {
      if (error instanceof ChatClientError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new ChatClientError(`AI 请求超时（${timeoutMs ?? this.defaultTimeoutMs}ms）`);
      }
      throw new ChatClientError(
        `调用 AI 服务失败：${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}