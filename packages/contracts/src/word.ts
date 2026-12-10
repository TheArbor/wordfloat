import { z } from "zod";
import { masteryStateSchema } from "./study";

export const meaningSchema = z.object({
  /** 词性，例如 n. / v. / adj. */
  partOfSpeech: z.string().min(1),
  /** 中文释义 */
  translation: z.string().min(1),
});
export type Meaning = z.infer<typeof meaningSchema>;

export const exampleSchema = z.object({
  /** 英文例句 */
  en: z.string().min(1),
  /** 例句中文翻译 */
  zh: z.string().min(1),
});
export type Example = z.infer<typeof exampleSchema>;

/** AI provider 必须产出的结构化释义，也是单词详情的主体。 */
export const wordDefinitionSchema = z.object({
  word: z.string().min(1),
  phonetic: z.string().default(""),
  meanings: z.array(meaningSchema).min(1),
  examples: z.array(exampleSchema).default([]),
  mnemonic: z.string().default(""),
});
export type WordDefinition = z.infer<typeof wordDefinitionSchema>;

/** 单词记录（详情接口返回）。 */
export const wordRecordSchema = wordDefinitionSchema.extend({
  id: z.number().int().positive(),
  createdAt: z.string(),
  masteryState: masteryStateSchema,
  correctStreak: z.number().int().min(0),
  masteredAt: z.string().nullable(),
  lastGradedAt: z.string().nullable(),
});
export type WordRecord = z.infer<typeof wordRecordSchema>;

/** 单词列表项（列表接口返回，不携带例句与记忆提示）。 */
export const wordSummarySchema = z.object({
  id: z.number().int().positive(),
  word: z.string(),
  phonetic: z.string(),
  /** 第一条中文释义，用于列表预览 */
  brief: z.string(),
  createdAt: z.string(),
  masteryState: masteryStateSchema,
  correctStreak: z.number().int().min(0),
});
export type WordSummary = z.infer<typeof wordSummarySchema>;