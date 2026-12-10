import { useCallback, useEffect, useRef, useState } from "react";
import type { AddWordResponse } from "@wordfloat/contracts";
import type { FloatMode } from "../../../shared/desktopApi";
import { AuthForm } from "./AuthForm";
import { PasswordChangeForm } from "./PasswordChangeForm";
import {
  ArrowUpIcon,
  BookIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EyeOffIcon,
  RefreshIcon,
  SettingsIcon,
} from "./Icons";
import { WordCard } from "./WordCard";
import { useAppSession } from "../hooks/useAppSession";

type Status = "idle" | "loading" | "success" | "error";

/** 悬浮窗主界面：输入、查询、结果展示与登录引导。 */
export function FloatApp() {
  const { ready, user } = useAppSession();
  const [mode, setMode] = useState<FloatMode>("collapsed");
  const [word, setWord] = useState("");
  const [lastWord, setLastWord] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<AddWordResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const prevUserId = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const applyMode = useCallback(async (next: FloatMode): Promise<void> => {
    setMode(next);
    await window.wordfloat.window.setMode(next);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      prevUserId.current = null;
      setMode("auth");
      void window.wordfloat.window.setMode("auth");
      return;
    }
    if (prevUserId.current !== user.id) {
      const nextMode = user.mustChangePassword ? "expanded" : "collapsed";
      setMode(nextMode);
      void window.wordfloat.window.setMode(nextMode);
    }
    prevUserId.current = user.id;
  }, [ready, user]);

  useEffect(() => {
    return window.wordfloat.onFocusRequested(() => {
      if (user) {
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    });
  }, [user]);

  const submit = useCallback(
    async (value?: string): Promise<void> => {
      if (!user || status === "loading") return;
      const raw = (value ?? word).trim();
      if (!raw) {
        inputRef.current?.focus();
        return;
      }

      setLastWord(raw);
      setStatus("loading");
      setError(null);
      setNotice(null);
      setResult(null);
      void applyMode("expanded");

      const response = await window.wordfloat.words.add(raw);
      if (response.ok) {
        setResult(response.data);
        setWord("");
        setStatus("success");
        setNotice(response.data.created ? "已存入单词本" : "已在单词本中，未重复调用 AI");
        inputRef.current?.focus();
      } else {
        setError(response.error.message);
        setStatus("error");
      }
    },
    [applyMode, status, user, word],
  );

  const retry = (): void => {
    if (!lastWord) return;
    setWord(lastWord);
    void submit(lastWord);
  };

  const openLibrary = (tab: "words" | "settings"): void => {
    void window.wordfloat.window.openLibrary(tab);
  };

  if (!ready) {
    return (
      <div className="float-shell">
        <div className="float-card float-loading">正在加载…</div>
      </div>
    );
  }

  return (
    <div className="float-shell">
      <div className="float-card">
        <header className="float-header drag-region">
          <div className="brand">
            <span className="brand-logo">W</span>
            <span className="brand-name">词浮</span>
            {user && <span className="brand-user">{user.username}</span>}
          </div>
          <div className="window-actions no-drag">
            {user && !user.mustChangePassword && mode === "expanded" && (
              <button type="button" title="收起" onClick={() => void applyMode("collapsed")}>
                <ChevronDownIcon />
              </button>
            )}
            {user && !user.mustChangePassword && mode === "collapsed" && result && (
              <button type="button" title="展开" onClick={() => void applyMode("expanded")}>
                <ChevronUpIcon />
              </button>
            )}
            {user && (
              <button type="button" title="打开单词本" onClick={() => openLibrary("words")}>
                <BookIcon />
              </button>
            )}
            <button type="button" title="设置" onClick={() => openLibrary("settings")}>
              <SettingsIcon />
            </button>
            <button type="button" title="隐藏窗口" onClick={() => void window.wordfloat.window.hide()}>
              <EyeOffIcon />
            </button>
          </div>
        </header>

        {!user ? (
          <div className="float-body no-drag">
            <AuthForm compact />
          </div>
        ) : user.mustChangePassword ? (
          <div className="float-body no-drag">
            <PasswordChangeForm onDone={() => void applyMode("collapsed")} />
          </div>
        ) : (
          <>
            <div className="input-row no-drag">
              <input
                ref={inputRef}
                value={word}
                onChange={(event) => setWord(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                placeholder="输入英文单词，回车提交"
                spellCheck={false}
                autoFocus
              />
              <button
                type="button"
                className="submit-btn"
                title="查询并保存"
                disabled={status === "loading" || !word.trim()}
                onClick={() => void submit()}
              >
                {status === "loading" ? <span className="spinner" /> : <ArrowUpIcon />}
              </button>
            </div>

            {mode === "expanded" && (
              <div className="float-body no-drag">
                {status === "loading" && (
                  <div className="state-block">
                    <span className="spinner large" />
                    <p>AI 正在生成释义…</p>
                    <p className="muted">通常需要 2-10 秒</p>
                  </div>
                )}

                {status === "error" && error && (
                  <div className="error-block">
                    <p className="error-title">查询失败</p>
                    <p className="error-message">{error}</p>
                    <p className="muted">你的输入已保留，可直接重试。</p>
                    <button type="button" className="secondary-btn" onClick={retry}>
                      <RefreshIcon /> 重试「{lastWord}」
                    </button>
                  </div>
                )}

                {status === "success" && result && (
                  <div className="result">
                    {notice && <span className="badge">{notice}</span>}
                    <WordCard word={result.word} />
                  </div>
                )}

                {status === "idle" && (
                  <div className="state-block">
                    <p className="muted">输入一个英文单词开始查询。</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}