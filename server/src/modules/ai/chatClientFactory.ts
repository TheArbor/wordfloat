import { OpenAICompatibleChatClient, type ChatClient } from "./chatClient";
import type { ModelResolver } from "../aiConfig/modelResolver";

/** 每次调用按用户解析模型，再构造对应供应商的 ChatClient。 */
export interface UserChatClientFactory {
  forUser(userId: number): Promise<ChatClient>;
}

export class ModelChatClientFactory implements UserChatClientFactory {
  constructor(
    private readonly resolver: ModelResolver,
    private readonly timeoutMs: number,
  ) {}

  async forUser(userId: number): Promise<ChatClient> {
    const model = this.resolver.resolveForUser(userId);
    return new OpenAICompatibleChatClient(
      {
        baseUrl: model.baseUrl,
        apiKey: model.apiKey,
        model: model.modelKey,
        timeoutMs: this.timeoutMs,
      },
      this.timeoutMs,
    );
  }
}