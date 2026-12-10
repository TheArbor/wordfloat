import { z } from "zod";

/** 单词掌握状态。 */
export const masteryStateSchema = z.enum(["learning", "mastered"]);
export type MasteryState = z.infer<typeof masteryStateSchema>;

export const studyMaterialKindSchema = z.enum(["sentence", "passage"]);
export type StudyMaterialKind = z.infer<typeof studyMaterialKindSchema>;

export const studyVerdictSchema = z.enum(["correct", "partial", "wrong", "unverified"]);
export type StudyVerdict = z.infer<typeof studyVerdictSchema>;

/** 材料引用的新闻摘要元信息（只存摘要，不存全文）。 */
export const newsReferenceSchema = z.object({
  url: z.string().url(),
  title: z.string(),
  source: z.string(),
  publishedAt: z.string(),
});
export type NewsReference = z.infer<typeof newsReferenceSchema>;

/** 一轮学习中的一个材料：句子或短文。 */
export const studyMaterialSchema = z.object({
  id: z.number().int().positive(),
  position: z.number().int().min(0),
  kind: studyMaterialKindSchema,
  text: z.string(),
  targetWords: z.array(z.string()).min(1),
  news: newsReferenceSchema.nullable(),
});
export type StudyMaterial = z.infer<typeof studyMaterialSchema>;

export const studySessionStatusSchema = z.enum(["active", "graded"]);
export type StudySessionStatus = z.infer<typeof studySessionStatusSchema>;

/** 学习轮次（不含批改结果）。 */
export const studySessionSchema = z.object({
  id: z.number().int().positive(),
  status: studySessionStatusSchema,
  createdAt: z.string(),
  gradedAt: z.string().nullable(),
  score: z.number().nullable(),
  newMasteredCount: z.number().int(),
  materials: z.array(studyMaterialSchema).min(1),
});
export type StudySession = z.infer<typeof studySessionSchema>;

/** 单个材料的译文提交。 */
export const studyTranslationSchema = z.object({
  materialId: z.number().int().positive(),
  text: z.string().trim().min(1, "请填写这篇材料的翻译").max(10_000),
});
export type StudyTranslation = z.infer<typeof studyTranslationSchema>;

export const submitStudyAttemptRequestSchema = z.object({
  translations: z.array(studyTranslationSchema).length(7, "需要提交全部 7 篇材料的翻译"),
});
export type SubmitStudyAttemptRequest = z.infer<typeof submitStudyAttemptRequestSchema>;

/** 每个目标词的判定结果。evidence 必须是用户译文（去空白后）的子串。 */
export const wordJudgmentSchema = z.object({
  materialId: z.number().int().positive(),
  word: z.string(),
  verdict: studyVerdictSchema,
  evidence: z.string(),
  correction: z.string(),
  /** 服务端 evidence 校验是否通过；unverified 恒为 false。 */
  verified: z.boolean(),
  /** 判定后的掌握状态（unverified 时保持原状态）。 */
  stateAfter: masteryStateSchema,
  streakAfter: z.number().int().min(0),
});
export type WordJudgment = z.infer<typeof wordJudgmentSchema>;

export const studyAttemptResultSchema = z.object({
  attemptId: z.number().int().positive(),
  sessionId: z.number().int().positive(),
  score: z.number(),
  newMasteredCount: z.number().int(),
  gradedAt: z.string(),
  judgments: z.array(wordJudgmentSchema),
});
export type StudyAttemptResult = z.infer<typeof studyAttemptResultSchema>;

/** GET /api/study/sessions/:id 返回：轮次 + 已完成时的批改结果。 */
export const studySessionDetailSchema = studySessionSchema.extend({
  attempt: studyAttemptResultSchema.nullable(),
});
export type StudySessionDetail = z.infer<typeof studySessionDetailSchema>;

export const studyStatsSchema = z.object({
  totalWords: z.number().int(),
  learningCount: z.number().int(),
  masteredCount: z.number().int(),
  sessionsCompleted: z.number().int(),
  lastSessionAt: z.string().nullable(),
});
export type StudyStats = z.infer<typeof studyStatsSchema>;