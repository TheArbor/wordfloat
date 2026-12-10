import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  StudyAttemptResult,
  StudyMaterial,
  StudySessionDetail,
  StudyStats,
  StudyTranslation,
  WordJudgment,
} from "@wordfloat/contracts";
import { useAppSession } from "../hooks/useAppSession";
import { highlightTargetWords } from "../utils/highlight";
import { AuthForm } from "./AuthForm";
import {
  BookIcon,
  CheckIcon,
  ExternalLinkIcon,
  MonitorIcon,
  RefreshIcon,
  StudyIcon,
} from "./Icons";

const MIN_LEARNING_WORDS = 30;

const VERDICT_LABEL: Record<WordJudgment["verdict"], string> = {
  correct: "正确",
  partial: "半对",
  wrong: "错误",
  unverified: "未验证",
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** 独立学习窗口：组卷、逐篇翻译、一次批改与掌握进度。 */
export function StudyApp() {
  const { ready, user } = useAppSession();
  const [stats, setStats] = useState<StudyStats | null>(null);
  const [session, setSession] = useState<StudySessionDetail | null>(null);
  const [result, setResult] = useState<StudyAttemptResult | null>(null);
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [starting, setStarting] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async (): Promise<void> => {
    const response = await window.wordfloat.study.stats();
    if (response.ok) {
      setStats(response.data);
    } else {
      setError(response.error.message);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadStats();
    } else {
      setStats(null);
      setSession(null);
      setResult(null);
      setTranslations({});
    }
  }, [user, loadStats]);

  useEffect(() => {
    return window.wordfloat.onWordsChanged(() => {
      if (user) void loadStats();
    });
  }, [user, loadStats]);

  const filledCount = useMemo(
    () =>
      session?.materials.filter((material) => (translations[material.id] ?? "").trim()).length ?? 0,
    [session, translations],
  );

  const canStart = (stats?.learningCount ?? 0) >= MIN_LEARNING_WORDS;

  const start = async (): Promise<void> => {
    if (starting || !canStart) return;
    setStarting(true);
    setError(null);
    setResult(null);
    setSession(null);
    setTranslations({});

    const response = await window.wordfloat.study.startSession();
    setStarting(false);
    if (!response.ok) {
      setError(response.error.message);
      return;
    }
    setSession(response.data);
    setResult(response.data.attempt);
    void loadStats();
  };

  const submit = async (): Promise<void> => {
    if (!session || grading) return;
    if (filledCount !== session.materials.length) {
      setError(`请先完成全部 ${session.materials.length} 篇材料的翻译`);
      return;
    }

    setGrading(true);
    setError(null);
    const payload: StudyTranslation[] = session.materials.map((material) => ({
      materialId: material.id,
      text: translations[material.id] ?? "",
    }));

    const response = await window.wordfloat.study.submitAttempt(session.id, payload);
    setGrading(false);
    if (!response.ok) {
      setError(response.error.message);
      return;
    }

    setResult(response.data);
    setSession({
      ...session,
      status: "graded",
      score: response.data.score,
      newMasteredCount: response.data.newMasteredCount,
      gradedAt: response.data.gradedAt,
      attempt: response.data,
    });
    void loadStats();
  };

  const reset = (): void => {
    setSession(null);
    setResult(null);
    setTranslations({});
    setError(null);
    void loadStats();
  };

  const openLibrary = (): void => {
    void window.wordfloat.window.openLibrary("words");
  };

  return (
    <div className="study-screen">
      <header className="library-header study-header">
        <div className="library-brand">
          <span className="brand-logo">W</span>
          <div>
            <h1>WordFloat</h1>
            <p>AI 辅助学习</p>
          </div>
        </div>
        <div className="study-header-actions">
          <button type="button" className="secondary-btn" onClick={openLibrary}>
            <BookIcon /> 单词本
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => void window.wordfloat.window.showFloat()}
          >
            <MonitorIcon /> 悬浮窗
          </button>
        </div>
      </header>

      <main className="study-main">
        {!ready ? (
          <div className="empty-state">
            <span className="spinner large" />
            <p className="muted">正在加载…</p>
          </div>
        ) : !user ? (
          <div className="library-auth-wrap">
            <div className="auth-hero">
              <h2>登录后开始学习</h2>
              <p className="muted">
                学习记录、掌握状态和批改结果都保存在你自己的服务端。
              </p>
            </div>
            <AuthForm onSuccess={() => void loadStats()} />
          </div>
        ) : !session ? (
          <StartPanel
            stats={stats}
            starting={starting}
            canStart={canStart}
            error={error}
            onStart={() => void start()}
            onOpenLibrary={openLibrary}
            onRefresh={() => void loadStats()}
          />
        ) : result ? (
          <ResultPanel
            session={session}
            result={result}
            stats={stats}
            onAgain={reset}
            onOpenLibrary={openLibrary}
          />
        ) : (
          <Workspace
            session={session}
            translations={translations}
            filledCount={filledCount}
            grading={grading}
            error={error}
            onChange={(materialId, text) =>
              setTranslations((previous) => ({ ...previous, [materialId]: text }))
            }
            onSubmit={() => void submit()}
            onBack={() => setSession(null)}
          />
        )}
      </main>
    </div>
  );
}

function StartPanel(props: {
  stats: StudyStats | null;
  starting: boolean;
  canStart: boolean;
  error: string | null;
  onStart: () => void;
  onOpenLibrary: () => void;
  onRefresh: () => void;
}) {
  const { stats } = props;
  const shortfall = Math.max(0, MIN_LEARNING_WORDS - (stats?.learningCount ?? 0));

  return (
    <section className="study-start panel">
      <div className="study-start-copy">
        <span className="eyebrow">AI STUDY</span>
        <h2>一轮 = 5 个句子 + 2 篇短文</h2>
        <p>
          以国内英文媒体的新闻摘要为素材，用你未掌握的单词生成 7 篇材料；
          一次提交翻译，AI 按目标词逐个批改，并给出可核验的译文证据。
        </p>
        <ul className="study-rule-list">
          <li>连续两次判定为「对」才算掌握，半对或错会清零。</li>
          <li>已掌握词有 10% 概率被抽检，抽检错误会打回未掌握。</li>
          <li>短文 100–140 词，目标词密度 3%–6%，由服务端确定性校验。</li>
        </ul>

        <div className="study-stats-grid">
          <StatCard label="全部单词" value={stats?.totalWords ?? "—"} />
          <StatCard label="未掌握" value={stats?.learningCount ?? "—"} tone="learning" />
          <StatCard label="已掌握" value={stats?.masteredCount ?? "—"} tone="mastered" />
        </div>

        {stats && shortfall > 0 && (
          <div className="study-warning">
            未掌握单词不足：还需要 <strong>{shortfall}</strong> 个（当前 {stats.learningCount}/
            {MIN_LEARNING_WORDS}）。先去单词本添加并学习一些生词吧。
          </div>
        )}

        {props.error && (
          <div className="error-banner">
            <span>{props.error}</span>
            <button type="button" onClick={props.onRefresh}>
              <RefreshIcon size={14} /> 刷新
            </button>
          </div>
        )}

        <div className="study-start-actions">
          <button
            type="button"
            className="primary-btn study-primary"
            disabled={!props.canStart || props.starting}
            onClick={props.onStart}
          >
            {props.starting ? (
              <>
                <span className="spinner" /> 正在筛选新闻并组卷…
              </>
            ) : (
              <>
                <StudyIcon /> 开始一轮学习
              </>
            )}
          </button>
          <button type="button" className="secondary-btn" onClick={props.onOpenLibrary}>
            <BookIcon /> 去单词本
          </button>
        </div>
      </div>

      <aside className="study-side-card">
        <h3>本轮结构</h3>
        <div className="structure-row">
          <span className="structure-index">01</span>
          <div>
            <strong>5 个句子</strong>
            <p>每个句子 2 个目标词，快速进入状态。</p>
          </div>
        </div>
        <div className="structure-row">
          <span className="structure-index">02</span>
          <div>
            <strong>2 篇短文</strong>
            <p>每篇 100–140 词、5 个目标词，练真实语境。</p>
          </div>
        </div>
        <div className="structure-row">
          <span className="structure-index">03</span>
          <div>
            <strong>一次批改</strong>
            <p>提交全部 7 篇译文，逐词返回 verdict、证据与正确译法。</p>
          </div>
        </div>
        <p className="study-side-note">
          素材仅使用标题、摘要、来源、发布时间与原文链接，不抓取新闻全文。
        </p>
      </aside>
    </section>
  );
}

function StatCard(props: { label: string; value: number | string; tone?: string }) {
  return (
    <div className={`stat-card ${props.tone ?? ""}`}>
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  );
}

function Workspace(props: {
  session: StudySessionDetail;
  translations: Record<number, string>;
  filledCount: number;
  grading: boolean;
  error: string | null;
  onChange: (materialId: number, text: string) => void;
  onSubmit: () => void;
  onBack: () => void;
}) {
  const { session } = props;
  return (
    <div className="study-workspace">
      <div className="study-workspace-head">
        <div>
          <button type="button" className="link-btn" onClick={props.onBack}>
            ← 返回学习首页
          </button>
          <h2>本轮学习材料</h2>
          <p className="muted">
            共 {session.materials.length} 篇 · 目标词{" "}
            {session.materials.reduce((sum, material) => sum + material.targetWords.length, 0)} 个 ·
            完成 {props.filledCount}/{session.materials.length}
          </p>
        </div>
        <div className="study-progress">
          <span>{props.filledCount}</span> / {session.materials.length}
        </div>
      </div>

      {props.error && <div className="error-banner">{props.error}</div>}

      <div className="study-material-list">
        {session.materials.map((material) => (
          <StudyMaterialCard
            key={material.id}
            material={material}
            value={props.translations[material.id] ?? ""}
            onChange={(text) => props.onChange(material.id, text)}
          />
        ))}
      </div>

      <div className="study-submit-bar">
        <div>
          <strong>一次提交全部翻译</strong>
          <p className="muted">服务端会逐个目标词校验 evidence，未匹配的证据不计入连续正确。</p>
        </div>
        <button
          type="button"
          className="primary-btn study-primary"
          disabled={props.grading || props.filledCount !== session.materials.length}
          onClick={props.onSubmit}
        >
          {props.grading ? (
            <>
              <span className="spinner" /> 正在批改…
            </>
          ) : (
            <>
              <CheckIcon /> 提交全部 7 篇批改
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function StudyMaterialCard(props: {
  material: StudyMaterial;
  value: string;
  onChange: (text: string) => void;
}) {
  const { material } = props;
  return (
    <article className="study-material-card">
      <header>
        <span className="material-index">{String(material.position + 1).padStart(2, "0")}</span>
        <span className={`material-kind ${material.kind}`}>
          {material.kind === "sentence" ? "句子" : "短文"}
        </span>
        <div className="target-chips">
          {material.targetWords.map((word) => (
            <span className="target-chip" key={word}>
              {word}
            </span>
          ))}
        </div>
      </header>

      <p className="study-material-text">
        {highlightTargetWords(material.text, material.targetWords)}
      </p>

      {material.news && (
        <div className="news-meta">
          <div>
            <span className="news-source">{material.news.source}</span>
            <span className="news-date">{formatDate(material.news.publishedAt)}</span>
          </div>
          <button
            type="button"
            className="news-link"
            title={material.news.url}
            onClick={() => void window.wordfloat.window.openExternal(material.news!.url)}
          >
            {material.news.title} <ExternalLinkIcon />
          </button>
        </div>
      )}

      <textarea
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        placeholder="输入这篇材料的中文翻译…"
        rows={material.kind === "passage" ? 5 : 3}
      />
    </article>
  );
}

function ResultPanel(props: {
  session: StudySessionDetail;
  result: StudyAttemptResult;
  stats: StudyStats | null;
  onAgain: () => void;
  onOpenLibrary: () => void;
}) {
  const { session, result } = props;
  const materialById = new Map(session.materials.map((material) => [material.id, material]));

  return (
    <div className="study-result">
      <section className="study-score-card">
        <div>
          <span className="eyebrow">本轮批改完成</span>
          <div className="score-line">
            <strong>{result.score}</strong>
            <span>/ 100</span>
          </div>
          <p className="muted">
            本轮新掌握 <strong>{result.newMasteredCount}</strong> 个单词
            {props.stats && ` · 累计已掌握 ${props.stats.masteredCount}/${props.stats.totalWords}`}
          </p>
        </div>
        <div className="study-score-actions">
          <button type="button" className="primary-btn study-primary" onClick={props.onAgain}>
            <StudyIcon /> 再来一轮
          </button>
          <button type="button" className="secondary-btn" onClick={props.onOpenLibrary}>
            <BookIcon /> 查看单词本
          </button>
        </div>
      </section>

      <div className="judgment-list">
        {session.materials.map((material) => {
          const judgments = result.judgments.filter(
            (judgment) => judgment.materialId === material.id,
          );
          return (
            <article className="judgment-card" key={material.id}>
              <header>
                <span className="material-index">{String(material.position + 1).padStart(2, "0")}</span>
                <span className={`material-kind ${material.kind}`}>
                  {material.kind === "sentence" ? "句子" : "短文"}
                </span>
                <span className="muted">
                  {materialById.get(material.id)?.targetWords.length ?? 0} 个目标词
                </span>
              </header>
              <p className="judgment-text">
                {highlightTargetWords(material.text, material.targetWords)}
              </p>
              <div className="judgment-rows">
                {judgments.map((judgment, index) => (
                  <div className="judgment-row" key={`${judgment.word}-${index}`}>
                    <div className="judgment-word">
                      <strong>{judgment.word}</strong>
                      <span className={`verdict ${judgment.verdict}`}>
                        {VERDICT_LABEL[judgment.verdict]}
                      </span>
                      <span className={`mastery-mini ${judgment.stateAfter}`}>
                        {judgment.stateAfter === "mastered"
                          ? "已掌握"
                          : `未掌握 · ${judgment.streakAfter}/2`}
                      </span>
                    </div>
                    <p className="judgment-evidence">
                      证据：
                      {judgment.evidence ? `“${judgment.evidence}”` : "（无）"}
                      {!judgment.verified && (
                        <span className="unverified-note">证据未在译文中找到，未计入连续正确</span>
                      )}
                    </p>
                    <p className="judgment-correction">正确译法：{judgment.correction}</p>
                  </div>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}