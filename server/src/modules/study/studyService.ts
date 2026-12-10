import type {
  NewsReference,
  StudyAttemptResult,
  StudyMaterialKind,
  StudySessionDetail,
  StudyStats,
  StudyTranslation,
  StudyVerdict,
  WordJudgment,
} from "@wordfloat/contracts";
import { AppError } from "../../lib/errors";
import type {
  GeneratedStudyMaterial,
  StudyMaterialAssignment,
  StudyMaterialProvider,
} from "../ai/studyMaterialProvider";
import {
  StudyMaterialProviderError,
} from "../ai/studyMaterialProvider";
import {
  TranslationGraderError,
  type RawWordJudgment,
  type TranslationGrader,
} from "../ai/translationGrader";
import type { NewsCandidate } from "../news/newsSource";
import { toNewsReference } from "../news/newsSource";
import type { NewsService } from "../news/newsService";
import type { WordRepository } from "../words/wordRepository";
import { evidenceMatches } from "./evidence";
import {
  STUDY_RULES,
  validateStudyMaterialPlan,
  type ValidationIssue,
} from "./materialValidation";
import type {
  NewStudyMaterial,
  StoredAttempt,
  StoredStudyMaterial,
  StoredStudySession,
  StoredTarget,
  StudyRepository,
} from "./studyRepository";
import { applyWordMastery, type MasterySnapshot } from "./wordMastery";

export interface StudyServiceOptions {
  words: WordRepository;
  news: NewsService;
  materials: StudyMaterialProvider;
  grader: TranslationGrader;
  repository: StudyRepository;
  newsTopics: string[];
  reviewSampleRate: number;
  random?: () => number;
  now?: () => Date;
}

/**
 * 学习轮次编排：选题 → 拉取新闻摘要 → 生成并确定性校验材料 → 批改 → 状态机落库。
 * 路由只做参数解析和响应，不承载业务规则。
 */
export class StudyService {
  private readonly random: () => number;
  private readonly now: () => Date;

  constructor(private readonly options: StudyServiceOptions) {
    this.random = options.random ?? Math.random;
    this.now = options.now ?? (() => new Date());
  }

  async startSession(userId: number): Promise<StudySessionDetail> {
    const learningWords = this.options.words.listByState(userId, "learning");
    if (learningWords.length < STUDY_RULES.minLearningWords) {
      const shortfall = STUDY_RULES.minLearningWords - learningWords.length;
      throw new AppError(
        409,
        "STUDY_NOT_READY",
        `未掌握单词不足：还需要 ${shortfall} 个（当前 ${learningWords.length}/${STUDY_RULES.minLearningWords}）`,
        {
          required: STUDY_RULES.minLearningWords,
          available: learningWords.length,
          shortfall,
        },
      );
    }

    const masteredWords = this.options.words.listByState(userId, "mastered");
    const reviewWords = masteredWords
      .filter(() => this.random() < this.options.reviewSampleRate)
      .slice(0, 2);
    const reviewIds = new Set(reviewWords.map((word) => word.id));
    const learningPool = learningWords.filter((word) => !reviewIds.has(word.id));
    const learningNeeded = STUDY_RULES.totalTargetCount - reviewWords.length;
    const selectedLearning = shuffle(learningPool, this.random).slice(0, learningNeeded);

    const selected: StoredTarget[] = [
      ...reviewWords.map((word) => ({ id: word.id, word: word.word })),
      ...selectedLearning.map((word) => ({ id: word.id, word: word.word })),
    ];
    if (selected.length !== STUDY_RULES.totalTargetCount) {
      throw new AppError(409, "STUDY_NOT_READY", "可用单词数量不足以生成一轮学习");
    }

    const news = await this.options.news.getCandidates(
      this.options.newsTopics,
      STUDY_RULES.sentenceCount + STUDY_RULES.passageCount,
    );
    const selectedNews = news.slice(0, STUDY_RULES.sentenceCount + STUDY_RULES.passageCount);
    const assignments = buildAssignments(selected, selectedNews);
    const targetByWord = new Map(
      selected.map((target) => [target.word.toLowerCase(), target]),
    );

    const generated = await this.generateWithRetry(userId, assignments);
    const byPosition = new Map(generated.map((material) => [material.position, material]));

    const newMaterials: NewStudyMaterial[] = assignments.map((assignment) => {
      const material = byPosition.get(assignment.position);
      if (!material) {
        throw new AppError(502, "STUDY_MATERIAL_INVALID", "材料生成结果缺少位置");
      }
      return {
        position: assignment.position,
        kind: assignment.kind,
        text: material.text,
        targets: assignment.targetWords.map((word) => {
          const target = targetByWord.get(word.toLowerCase());
          if (!target) throw new Error(`目标词缺少 ID：${word}`);
          return target;
        }),
        news: toNewsReference(assignment.news),
      };
    });

    const sessionId = this.options.repository.createSession(
      userId,
      newMaterials,
      this.now().toISOString(),
    );
    return this.requireSession(userId, sessionId);
  }

  getSession(userId: number, sessionId: number): StudySessionDetail {
    return this.requireSession(userId, sessionId);
  }

  async submitAttempt(
    userId: number,
    sessionId: number,
    translations: StudyTranslation[],
  ): Promise<StudyAttemptResult> {
    const session = this.options.repository.getSession(userId, sessionId);
    if (!session) {
      throw new AppError(404, "STUDY_SESSION_NOT_FOUND", "学习轮次不存在");
    }

    const existing = this.options.repository.getAttempt(sessionId);
    if (session.status === "graded" && existing) {
      return toAttemptDto(existing);
    }

    const translationByMaterial = validateTranslations(session, translations);
    const gradingMaterials = session.materials.map((material) => ({
      position: material.position,
      text: material.text,
      targetWords: material.targets.map((target) => target.word),
      translation: translationByMaterial.get(material.id) ?? "",
    }));

    let rawJudgments: RawWordJudgment[];
    try {
      rawJudgments = await this.options.grader.grade(userId, { materials: gradingMaterials });
    } catch (error) {
      if (error instanceof AppError) throw error;
      const reason =
        error instanceof TranslationGraderError ? error.message : "批改服务异常";
      throw new AppError(502, "AI_UPSTREAM_ERROR", `批改失败：${reason}`);
    }

    const rawByKey = new Map<string, RawWordJudgment>();
    for (const judgment of rawJudgments) {
      rawByKey.set(`${judgment.position}:${judgment.word.toLowerCase()}`, judgment);
    }

    const nowIso = this.now().toISOString();
    const judged: Array<WordJudgment & { wordId: number | null }> = [];
    const masteryUpdates: Array<{
      wordId: number;
      update: MasterySnapshot;
    }> = [];

    for (const material of session.materials) {
      const translation = translationByMaterial.get(material.id) ?? "";
      for (const target of material.targets) {
        const raw = rawByKey.get(`${material.position}:${target.word.toLowerCase()}`);
        const verified = raw ? evidenceMatches(translation, raw.evidence) : false;
        const verdict: StudyVerdict = verified ? raw!.verdict : "unverified";
        const currentWord = this.options.words.findById(userId, target.id);
        const current: MasterySnapshot = currentWord
          ? {
              masteryState: currentWord.masteryState,
              correctStreak: currentWord.correctStreak,
              masteredAt: currentWord.masteredAt,
              lastGradedAt: currentWord.lastGradedAt,
            }
          : {
              masteryState: "learning",
              correctStreak: 0,
              masteredAt: null,
              lastGradedAt: null,
            };
        const transition = applyWordMastery(current, verdict, nowIso);
        if (currentWord) {
          masteryUpdates.push({ wordId: target.id, update: transition.update });
        }

        judged.push({
          materialId: material.id,
          wordId: currentWord ? target.id : null,
          word: target.word,
          verdict,
          evidence: raw?.evidence ?? "",
          correction: raw?.correction ?? "模型未返回该词的判定，请重试",
          verified,
          stateAfter: transition.update.masteryState,
          streakAfter: transition.update.correctStreak,
        });
      }
    }

    const score = calculateScore(judged);
    const attempt = this.options.repository.completeAttempt(
      {
        sessionId,
        score,
        gradedAt: nowIso,
        translations: [...translationByMaterial].map(([materialId, text]) => ({
          materialId,
          text,
        })),
        judgments: judged.map((judgment) => ({
          materialId: judgment.materialId,
          wordId: judgment.wordId,
          word: judgment.word,
          verdict: judgment.verdict,
          evidence: judgment.evidence,
          correction: judgment.correction,
          verified: judgment.verified,
          stateAfter: judgment.stateAfter,
          streakAfter: judgment.streakAfter,
        })),
      },
      () => {
        let newMastered = 0;
        for (const { wordId, update } of masteryUpdates) {
          const before = this.currentMastery(userId, wordId);
          if (before.masteryState === "learning" && update.masteryState === "mastered") {
            newMastered += 1;
          }
          this.options.words.updateMastery(userId, wordId, update);
        }
        return newMastered;
      },
    );

    return toAttemptDto(attempt);
  }

  stats(userId: number): StudyStats {
    return this.options.repository.stats(userId);
  }

  private requireSession(userId: number, sessionId: number): StudySessionDetail {
    const session = this.options.repository.getSession(userId, sessionId);
    if (!session) {
      throw new AppError(404, "STUDY_SESSION_NOT_FOUND", "学习轮次不存在");
    }
    return toSessionDto(session, this.options.repository.getAttempt(sessionId));
  }

  private currentMastery(userId: number, wordId: number): MasterySnapshot {
    const word = this.options.words.findById(userId, wordId);
    if (!word) {
      return {
        masteryState: "learning",
        correctStreak: 0,
        masteredAt: null,
        lastGradedAt: null,
      };
    }
    return {
      masteryState: word.masteryState,
      correctStreak: word.correctStreak,
      masteredAt: word.masteredAt,
      lastGradedAt: word.lastGradedAt,
    };
  }

  private async generateWithRetry(
    userId: number,
    assignments: StudyMaterialAssignment[],
  ): Promise<GeneratedStudyMaterial[]> {
    let lastIssues: ValidationIssue[] = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let generated: GeneratedStudyMaterial[];
      try {
        generated = await this.options.materials.generate(userId, { assignments });
      } catch (error) {
        if (error instanceof AppError) throw error;
        const reason =
          error instanceof StudyMaterialProviderError ? error.message : "材料生成服务异常";
        throw new AppError(502, "AI_UPSTREAM_ERROR", `学习材料生成失败：${reason}`);
      }

      const issues = validateStudyMaterialPlan({ assignments }, generated);
      if (issues.length === 0) return generated;
      lastIssues = issues;
    }

    throw new AppError(
      502,
      "STUDY_MATERIAL_INVALID",
      "学习材料未通过确定性校验（已重试 1 次）",
      { issues: lastIssues },
    );
  }
}

function buildAssignments(
  targets: StoredTarget[],
  news: NewsCandidate[],
): StudyMaterialAssignment[] {
  if (targets.length !== STUDY_RULES.totalTargetCount) {
    throw new Error("目标词数量不正确");
  }
  if (news.length < STUDY_RULES.sentenceCount + STUDY_RULES.passageCount) {
    throw new Error("新闻摘要数量不足");
  }

  const assignments: StudyMaterialAssignment[] = [];
  let cursor = 0;
  for (let index = 0; index < STUDY_RULES.sentenceCount; index += 1) {
    assignments.push({
      position: index,
      kind: "sentence",
      targetWords: targets
        .slice(cursor, cursor + STUDY_RULES.sentenceTargetCount)
        .map((target) => target.word),
      news: news[index]!,
    });
    cursor += STUDY_RULES.sentenceTargetCount;
  }
  for (let index = 0; index < STUDY_RULES.passageCount; index += 1) {
    const position = STUDY_RULES.sentenceCount + index;
    assignments.push({
      position,
      kind: "passage",
      targetWords: targets
        .slice(cursor, cursor + STUDY_RULES.passageTargetCount)
        .map((target) => target.word),
      news: news[position]!,
    });
    cursor += STUDY_RULES.passageTargetCount;
  }
  return assignments;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex]!, copy[index]!];
  }
  return copy;
}

function validateTranslations(
  session: StoredStudySession,
  translations: StudyTranslation[],
): Map<number, string> {
  if (translations.length !== session.materials.length) {
    throw new AppError(
      400,
      "STUDY_INVALID_TRANSLATION",
      `需要提交全部 ${session.materials.length} 篇材料的翻译`,
    );
  }

  const materialIds = new Set(session.materials.map((material) => material.id));
  const byMaterial = new Map<number, string>();
  for (const translation of translations) {
    if (!materialIds.has(translation.materialId)) {
      throw new AppError(400, "STUDY_INVALID_TRANSLATION", "提交了不属于本轮学习的材料");
    }
    if (!translation.text.trim()) {
      throw new AppError(400, "STUDY_INVALID_TRANSLATION", "译文不能为空");
    }
    if (byMaterial.has(translation.materialId)) {
      throw new AppError(400, "STUDY_INVALID_TRANSLATION", "同一材料不能重复提交");
    }
    byMaterial.set(translation.materialId, translation.text);
  }
  if (byMaterial.size !== session.materials.length) {
    throw new AppError(400, "STUDY_INVALID_TRANSLATION", "缺少部分材料的翻译");
  }
  return byMaterial;
}

function calculateScore(judgments: Array<{ verdict: StudyVerdict }>): number {
  const total = judgments.length;
  if (total === 0) return 0;
  const points = judgments.reduce((sum, judgment) => {
    if (judgment.verdict === "correct") return sum + 1;
    if (judgment.verdict === "partial") return sum + 0.5;
    return sum;
  }, 0);
  return Math.round((points / total) * 1000) / 10;
}

function toSessionDto(
  session: StoredStudySession,
  attempt: StoredAttempt | null,
): StudySessionDetail {
  return {
    id: session.id,
    status: session.status,
    createdAt: session.createdAt,
    gradedAt: session.gradedAt,
    score: session.score,
    newMasteredCount: session.newMasteredCount,
    materials: session.materials.map((material) => toMaterialDto(material)),
    attempt: attempt ? toAttemptDto(attempt) : null,
  };
}

function toMaterialDto(material: StoredStudyMaterial) {
  return {
    id: material.id,
    position: material.position,
    kind: material.kind,
    text: material.text,
    targetWords: material.targets.map((target) => target.word),
    news: material.news,
  };
}

function toAttemptDto(attempt: StoredAttempt): StudyAttemptResult {
  return {
    attemptId: attempt.id,
    sessionId: attempt.sessionId,
    score: attempt.score,
    newMasteredCount: attempt.newMasteredCount,
    gradedAt: attempt.gradedAt,
    judgments: attempt.judgments.map((judgment) => ({
      materialId: judgment.materialId,
      word: judgment.word,
      verdict: judgment.verdict,
      evidence: judgment.evidence,
      correction: judgment.correction,
      verified: judgment.verified,
      stateAfter: judgment.stateAfter,
      streakAfter: judgment.streakAfter,
    })),
  };
}