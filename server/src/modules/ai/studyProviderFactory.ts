import type { AppConfig } from "../../config";
import type { ModelResolver } from "../aiConfig/modelResolver";
import { ModelChatClientFactory } from "./chatClientFactory";
import { MockStudyMaterialProvider } from "./mockStudyMaterialProvider";
import { MockTranslationGrader } from "./mockTranslationGrader";
import { OpenAIStudyMaterialProvider } from "./openaiStudyMaterialProvider";
import { OpenAITranslationGrader } from "./openaiTranslationGrader";
import type { StudyMaterialProvider } from "./studyMaterialProvider";
import type { TranslationGrader } from "./translationGrader";

export interface StudyAiProviders {
  materialProvider: StudyMaterialProvider;
  translationGrader: TranslationGrader;
}

/**
 * 学习 AI 工厂：只根据 mock/openai 模式选择实现，
 * 业务层不出现任何供应商判断。
 */
export function createStudyAiProviders(
  config: AppConfig,
  resolver: ModelResolver,
): StudyAiProviders {
  if (config.study.providerMode === "mock") {
    return {
      materialProvider: new MockStudyMaterialProvider(),
      translationGrader: new MockTranslationGrader(),
    };
  }

  const chatFactory = new ModelChatClientFactory(resolver, config.study.aiTimeoutMs);
  return {
    materialProvider: new OpenAIStudyMaterialProvider(chatFactory, config.study.aiTimeoutMs),
    translationGrader: new OpenAITranslationGrader(chatFactory, config.study.aiTimeoutMs),
  };
}