import { z } from "zod";
import { AppError } from "../../lib/errors";
import { ModelJsonError, parseJsonObject } from "./modelJson";
import { buildStudyMaterialMessages } from "./studyPrompts";
import type { UserChatClientFactory } from "./chatClientFactory";
import {
  StudyMaterialProviderError,
  type GeneratedStudyMaterial,
  type StudyMaterialProvider,
  type StudyMaterialRequest,
} from "./studyMaterialProvider";

const generatedMaterialSchema = z.object({
  position: z.number().int().min(0),
  kind: z.enum(["sentence", "passage"]),
  text: z.string().min(1),
  targetWords: z.array(z.string()),
  newsUrl: z.string().min(1),
});

const generatedPlanSchema = z.object({
  materials: z.array(generatedMaterialSchema).min(1),
});

export class OpenAIStudyMaterialProvider implements StudyMaterialProvider {
  readonly name = "openai-study-material";

  constructor(
    private readonly chatFactory: UserChatClientFactory,
    private readonly timeoutMs: number,
  ) {}

  async generate(userId: number, request: StudyMaterialRequest): Promise<GeneratedStudyMaterial[]> {
    let content: string;
    try {
      const chat = await this.chatFactory.forUser(userId);
      content = await chat.complete(buildStudyMaterialMessages(request), this.timeoutMs);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new StudyMaterialProviderError(
        error instanceof Error ? error.message : String(error),
      );
    }

    try {
      const parsed = generatedPlanSchema.safeParse(parseJsonObject(content));
      if (!parsed.success) {
        throw new StudyMaterialProviderError("AI 返回的学习材料结构不符合约定");
      }
      return parsed.data.materials;
    } catch (error) {
      if (error instanceof StudyMaterialProviderError) throw error;
      if (error instanceof ModelJsonError) {
        throw new StudyMaterialProviderError(error.message);
      }
      throw new StudyMaterialProviderError(
        error instanceof Error ? error.message : "学习材料解析失败",
      );
    }
  }
}