import { z } from "zod";
import { AppError } from "../../lib/errors";
import { ModelJsonError, parseJsonObject } from "./modelJson";
import { buildTranslationGradingMessages } from "./studyPrompts";
import type { UserChatClientFactory } from "./chatClientFactory";
import {
  TranslationGraderError,
  type GradingRequest,
  type RawWordJudgment,
  type TranslationGrader,
} from "./translationGrader";

const judgmentSchema = z.object({
  position: z.number().int().min(0),
  word: z.string().min(1),
  verdict: z.enum(["correct", "partial", "wrong"]),
  evidence: z.string(),
  correction: z.string(),
});

const gradeResponseSchema = z.object({
  judgments: z.array(judgmentSchema),
});

export class OpenAITranslationGrader implements TranslationGrader {
  readonly name = "openai-translation-grader";

  constructor(
    private readonly chatFactory: UserChatClientFactory,
    private readonly timeoutMs: number,
  ) {}

  async grade(userId: number, request: GradingRequest): Promise<RawWordJudgment[]> {
    let content: string;
    try {
      const chat = await this.chatFactory.forUser(userId);
      content = await chat.complete(buildTranslationGradingMessages(request.materials), this.timeoutMs);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new TranslationGraderError(
        error instanceof Error ? error.message : String(error),
      );
    }

    try {
      const parsed = gradeResponseSchema.safeParse(parseJsonObject(content));
      if (!parsed.success) {
        throw new TranslationGraderError("AI 返回的批改结构不符合约定");
      }
      return parsed.data.judgments;
    } catch (error) {
      if (error instanceof TranslationGraderError) throw error;
      if (error instanceof ModelJsonError) {
        throw new TranslationGraderError(error.message);
      }
      throw new TranslationGraderError(
        error instanceof Error ? error.message : "批改结果解析失败",
      );
    }
  }
}