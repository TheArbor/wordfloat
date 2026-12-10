import { useCallback, useEffect, useState } from "react";
import type { MasteryState, WordRecord, WordSummary } from "@wordfloat/contracts";
import { SearchIcon, TrashIcon, CloseIcon, RefreshIcon } from "./Icons";
import { WordCard } from "./WordCard";

const PAGE_SIZE = 20;
type StateFilter = "all" | MasteryState;

function formatSyncTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("zh-CN", { hour12: false });
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** 单词本：搜索、掌握状态筛选、滚动加载、详情、删除。 */
export function WordsPanel() {
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [items, setItems] = useState<WordSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<WordRecord | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(
    async (nextPage: number, search: string, state: StateFilter, append: boolean) => {
      setLoading(true);
      setError(null);
      const result = await window.wordfloat.words.list({
        q: search.trim() || undefined,
        state: state === "all" ? undefined : state,
        page: nextPage,
        size: PAGE_SIZE,
      });
      if (result.ok) {
        setItems((previous) => (append ? [...previous, ...result.data.items] : result.data.items));
        setTotal(result.data.total);
        setServerTime(result.data.serverTime);
        setPage(nextPage);
      } else {
        setError(result.error.message);
      }
      setLoading(false);
    },
    [],
  );

  useEffect(() => {
    const timer = setTimeout(() => void load(1, query, stateFilter, false), 300);
    return () => clearTimeout(timer);
  }, [query, stateFilter, load]);

  useEffect(() => {
    return window.wordfloat.onWordsChanged(() => {
      void load(1, query, stateFilter, false);
    });
  }, [load, query, stateFilter]);

  const openDetail = async (id: number): Promise<void> => {
    setDetailBusy(true);
    const result = await window.wordfloat.words.get(id);
    setDetailBusy(false);
    if (result.ok) {
      setDetail(result.data);
    } else {
      setError(result.error.message);
    }
  };

  const remove = async (id: number): Promise<void> => {
    if (!window.confirm("确定要删除这个单词吗？删除后不可恢复。")) return;
    setBusyId(id);
    setError(null);
    const result = await window.wordfloat.words.remove(id);
    setBusyId(null);
    if (result.ok) {
      if (detail?.id === id) setDetail(null);
    } else {
      setError(result.error.message);
    }
  };

  const hasMore = items.length < total;

  return (
    <section className="panel words-panel">
      <div className="panel-head">
        <div>
          <h2>我的生词本</h2>
          <p className="muted">
            共 {total} 个单词 · 最近同步 {formatSyncTime(serverTime)}
          </p>
        </div>
        <div className="search-box">
          <SearchIcon />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索单词…"
            spellCheck={false}
          />
          {query && (
            <button type="button" title="清空搜索" onClick={() => setQuery("")}>
              <CloseIcon size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="word-filters" role="tablist">
        {(
          [
            ["all", "全部"],
            ["learning", "未掌握"],
            ["mastered", "已掌握"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={stateFilter === value}
            className={stateFilter === value ? "active" : ""}
            onClick={() => setStateFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="error-banner">
          <span>{error}</span>
          <button type="button" onClick={() => void load(1, query, stateFilter, false)}>
            <RefreshIcon size={14} /> 重试
          </button>
        </div>
      )}

      {!loading && items.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">{query ? "没有找到匹配的单词" : "这里还没有单词"}</p>
          <p className="muted">
            {query
              ? "换个关键词或筛选条件试试。"
              : stateFilter === "mastered"
                ? "完成两轮全对的学习后，单词会出现在这里。"
                : "在悬浮窗输入英文单词，回车后会自动保存到这里。"}
          </p>
        </div>
      ) : (
        <div className="word-list">
          {items.map((item) => (
            <div
              key={item.id}
              className="word-row"
              role="button"
              tabIndex={0}
              onClick={() => void openDetail(item.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  void openDetail(item.id);
                }
              }}
            >
              <div className="word-row-main">
                <span className="word-row-word">{item.word}</span>
                {item.phonetic && <span className="word-row-phonetic">{item.phonetic}</span>}
                <span className={`mastery-mini ${item.masteryState}`}>
                  {item.masteryState === "mastered"
                    ? "已掌握"
                    : `未掌握${item.correctStreak > 0 ? ` · ${item.correctStreak}/2` : ""}`}
                </span>
              </div>
              <p className="word-row-brief">{item.brief}</p>
              <span className="word-row-date">{formatDate(item.createdAt)}</span>
              <button
                type="button"
                className="icon-btn danger"
                title="删除"
                disabled={busyId === item.id}
                onClick={(event) => {
                  event.stopPropagation();
                  void remove(item.id);
                }}
              >
                {busyId === item.id ? <span className="spinner" /> : <TrashIcon size={15} />}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="list-footer">
        {loading ? (
          <span className="muted">
            <span className="spinner" /> 加载中…
          </span>
        ) : hasMore ? (
          <button
            type="button"
            className="secondary-btn"
            onClick={() => void load(page + 1, query, stateFilter, true)}
          >
            加载更多（{total - items.length}）
          </button>
        ) : (
          items.length > 0 && <span className="muted">已加载全部</span>
        )}
      </div>

      {(detailBusy || detail) && (
        <div className="overlay" onClick={() => setDetail(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="modal-close icon-btn"
              title="关闭"
              onClick={() => setDetail(null)}
            >
              <CloseIcon />
            </button>
            {detailBusy || !detail ? (
              <div className="state-block">
                <span className="spinner large" />
                <p>加载中…</p>
              </div>
            ) : (
              <>
                <WordCard word={detail} />
                <div className="modal-actions">
                  <button
                    type="button"
                    className="danger-btn"
                    disabled={busyId === detail.id}
                    onClick={() => void remove(detail.id)}
                  >
                    <TrashIcon /> 删除这个单词
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
