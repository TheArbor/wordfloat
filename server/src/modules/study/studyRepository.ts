import type {
  MasteryState,
  NewsReference,
  StudyMaterialKind,
  StudySessionStatus,
  StudyStats,
  StudyVerdict,
} from "@wordfloat/contracts";
import type { DatabaseConnection } from "../../db/database";

export interface StoredTarget {
  id: number;
  word: string;
}

export interface NewStudyMaterial {
  position: number;
  kind: StudyMaterialKind;
  text: string;
  targets: StoredTarget[];
  news: NewsReference | null;
}

export interface StoredStudyMaterial {
  id: number;
  position: number;
  kind: StudyMaterialKind;
  text: string;
  targets: StoredTarget[];
  news: NewsReference | null;
  translation: string | null;
}

export interface StoredStudySession {
  id: number;
  userId: number;
  status: StudySessionStatus;
  createdAt: string;
  submittedAt: string | null;
  gradedAt: string | null;
  score: number | null;
  newMasteredCount: number;
  materials: StoredStudyMaterial[];
}

export interface StoredJudgment {
  id: number;
  materialId: number;
  wordId: number | null;
  word: string;
  verdict: StudyVerdict;
  evidence: string;
  correction: string;
  verified: boolean;
  stateAfter: MasteryState;
  streakAfter: number;
}

export interface StoredAttempt {
  id: number;
  sessionId: number;
  score: number;
  newMasteredCount: number;
  gradedAt: string;
  judgments: StoredJudgment[];
}

export interface CompleteAttemptInput {
  sessionId: number;
  score: number;
  gradedAt: string;
  translations: Array<{ materialId: number; text: string }>;
  judgments: Array<{
    materialId: number;
    wordId: number | null;
    word: string;
    verdict: StudyVerdict;
    evidence: string;
    correction: string;
    verified: boolean;
    stateAfter: MasteryState;
    streakAfter: number;
  }>;
}

export interface StudyRepository {
  createSession(userId: number, materials: NewStudyMaterial[], createdAt: string): number;
  getSession(userId: number, sessionId: number): StoredStudySession | null;
  getAttempt(sessionId: number): StoredAttempt | null;
  /** 在事务内执行掌握度更新并保存 attempt/judgments；回调返回本轮新掌握数量。 */
  completeAttempt(
    input: CompleteAttemptInput,
    applyMastery: () => number,
  ): StoredAttempt;
  stats(userId: number): StudyStats;
}

interface SessionRow {
  id: number;
  user_id: number;
  status: StudySessionStatus;
  created_at: string;
  submitted_at: string | null;
  graded_at: string | null;
  score: number | null;
  new_mastered_count: number;
}

interface MaterialRow {
  id: number;
  position: number;
  kind: StudyMaterialKind;
  text: string;
  target_words_json: string;
  news_url: string | null;
  news_title: string | null;
  news_source: string | null;
  news_published_at: string | null;
  translation: string | null;
}

interface AttemptRow {
  id: number;
  session_id: number;
  score: number;
  new_mastered_count: number;
  created_at: string;
}

interface JudgmentRow {
  id: number;
  material_id: number;
  word_id: number | null;
  word: string;
  verdict: StudyVerdict;
  evidence: string;
  correction: string;
  verified: number;
  state_after: MasteryState;
  streak_after: number;
}

export class SqliteStudyRepository implements StudyRepository {
  constructor(private readonly db: DatabaseConnection) {}

  createSession(userId: number, materials: NewStudyMaterial[], createdAt: string): number {
    const insertSession = this.db.prepare(
      `INSERT INTO study_sessions (user_id, status, created_at)
       VALUES (?, 'active', ?)`,
    );
    const insertMaterial = this.db.prepare(
      `INSERT INTO study_passages
         (session_id, position, kind, text, target_words_json,
          news_url, news_title, news_source, news_published_at)
       VALUES
         (@sessionId, @position, @kind, @text, @targetWordsJson,
          @newsUrl, @newsTitle, @newsSource, @newsPublishedAt)`,
    );

    const run = this.db.transaction(() => {
      const session = insertSession.run(userId, createdAt);
      const sessionId = Number(session.lastInsertRowid);
      for (const material of materials) {
        insertMaterial.run({
          sessionId,
          position: material.position,
          kind: material.kind,
          text: material.text,
          targetWordsJson: JSON.stringify(material.targets),
          newsUrl: material.news?.url ?? null,
          newsTitle: material.news?.title ?? null,
          newsSource: material.news?.source ?? null,
          newsPublishedAt: material.news?.publishedAt ?? null,
        });
      }
      return sessionId;
    });
    return run();
  }

  getSession(userId: number, sessionId: number): StoredStudySession | null {
    const session = this.db
      .prepare("SELECT * FROM study_sessions WHERE id = ? AND user_id = ?")
      .get(sessionId, userId) as SessionRow | undefined;
    if (!session) return null;

    const materialRows = this.db
      .prepare("SELECT * FROM study_passages WHERE session_id = ? ORDER BY position ASC")
      .all(sessionId) as MaterialRow[];

    return {
      id: session.id,
      userId: session.user_id,
      status: session.status,
      createdAt: session.created_at,
      submittedAt: session.submitted_at,
      gradedAt: session.graded_at,
      score: session.score,
      newMasteredCount: session.new_mastered_count,
      materials: materialRows.map(toStoredMaterial),
    };
  }

  getAttempt(sessionId: number): StoredAttempt | null {
    const attempt = this.db
      .prepare("SELECT * FROM study_attempts WHERE session_id = ?")
      .get(sessionId) as AttemptRow | undefined;
    if (!attempt) return null;

    const judgmentRows = this.db
      .prepare("SELECT * FROM word_judgments WHERE attempt_id = ? ORDER BY id ASC")
      .all(attempt.id) as JudgmentRow[];

    return {
      id: attempt.id,
      sessionId: attempt.session_id,
      score: attempt.score,
      newMasteredCount: attempt.new_mastered_count,
      gradedAt: attempt.created_at,
      judgments: judgmentRows.map((row) => ({
        id: row.id,
        materialId: row.material_id,
        wordId: row.word_id,
        word: row.word,
        verdict: row.verdict,
        evidence: row.evidence,
        correction: row.correction,
        verified: row.verified === 1,
        stateAfter: row.state_after,
        streakAfter: row.streak_after,
      })),
    };
  }

  completeAttempt(
    input: CompleteAttemptInput,
    applyMastery: () => number,
  ): StoredAttempt {
    const updateSession = this.db.prepare(
      `UPDATE study_sessions
       SET status = 'graded', submitted_at = @gradedAt, graded_at = @gradedAt,
           score = @score, new_mastered_count = @newMasteredCount
       WHERE id = @sessionId`,
    );
    const updateTranslation = this.db.prepare(
      "UPDATE study_passages SET translation = ? WHERE id = ? AND session_id = ?",
    );
    const insertAttempt = this.db.prepare(
      `INSERT INTO study_attempts (session_id, score, new_mastered_count, created_at)
       VALUES (@sessionId, @score, @newMasteredCount, @gradedAt)`,
    );
    const insertJudgment = this.db.prepare(
      `INSERT INTO word_judgments
         (attempt_id, session_id, material_id, word_id, word, verdict,
          evidence, correction, verified, state_after, streak_after, created_at)
       VALUES
         (@attemptId, @sessionId, @materialId, @wordId, @word, @verdict,
          @evidence, @correction, @verified, @stateAfter, @streakAfter, @gradedAt)`,
    );

    const run = this.db.transaction(() => {
      const newMasteredCount = applyMastery();
      updateSession.run({
        sessionId: input.sessionId,
        gradedAt: input.gradedAt,
        score: input.score,
        newMasteredCount,
      });
      for (const translation of input.translations) {
        updateTranslation.run(translation.text, translation.materialId, input.sessionId);
      }
      const attempt = insertAttempt.run({
        sessionId: input.sessionId,
        score: input.score,
        newMasteredCount,
        gradedAt: input.gradedAt,
      });
      const attemptId = Number(attempt.lastInsertRowid);
      for (const judgment of input.judgments) {
        insertJudgment.run({
          attemptId,
          sessionId: input.sessionId,
          materialId: judgment.materialId,
          wordId: judgment.wordId,
          word: judgment.word,
          verdict: judgment.verdict,
          evidence: judgment.evidence,
          correction: judgment.correction,
          verified: judgment.verified ? 1 : 0,
          stateAfter: judgment.stateAfter,
          streakAfter: judgment.streakAfter,
          gradedAt: input.gradedAt,
        });
      }
      return attemptId;
    });

    const attemptId = run();
    const saved = this.getAttempt(input.sessionId);
    if (!saved || saved.id !== attemptId) {
      throw new Error("批改结果保存失败");
    }
    return saved;
  }

  stats(userId: number): StudyStats {
    const counts = this.db
      .prepare(
        `SELECT mastery_state AS state, COUNT(*) AS count
         FROM words WHERE user_id = ? GROUP BY mastery_state`,
      )
      .all(userId) as Array<{ state: MasteryState; count: number }>;
    const learning = counts.find((row) => row.state === "learning")?.count ?? 0;
    const mastered = counts.find((row) => row.state === "mastered")?.count ?? 0;

    const sessionStats = this.db
      .prepare(
        `SELECT COUNT(*) AS count, MAX(graded_at) AS last_graded
         FROM study_sessions WHERE user_id = ? AND status = 'graded'`,
      )
      .get(userId) as { count: number; last_graded: string | null };

    return {
      totalWords: learning + mastered,
      learningCount: learning,
      masteredCount: mastered,
      sessionsCompleted: sessionStats.count,
      lastSessionAt: sessionStats.last_graded,
    };
  }
}

function parseTargets(json: string): StoredTarget[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StoredTarget =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as StoredTarget).id === "number" &&
          typeof (item as StoredTarget).word === "string",
      )
      .map((item) => ({ id: item.id, word: item.word }));
  } catch {
    return [];
  }
}

function toStoredMaterial(row: MaterialRow): StoredStudyMaterial {
  const news =
    row.news_url && row.news_title && row.news_source && row.news_published_at
      ? {
          url: row.news_url,
          title: row.news_title,
          source: row.news_source,
          publishedAt: row.news_published_at,
        }
      : null;

  return {
    id: row.id,
    position: row.position,
    kind: row.kind,
    text: row.text,
    targets: parseTargets(row.target_words_json),
    news,
    translation: row.translation,
  };
}