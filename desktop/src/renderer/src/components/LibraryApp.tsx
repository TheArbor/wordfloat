import { useEffect, useState } from "react";
import type { LibraryTab } from "../../../shared/desktopApi";
import { useAppSession } from "../hooks/useAppSession";
import { AuthForm } from "./AuthForm";
import { BookIcon, MonitorIcon, SettingsIcon, StudyIcon } from "./Icons";
import { SettingsPanel } from "./SettingsPanel";
import { WordsPanel } from "./WordsPanel";

function readInitialTab(): LibraryTab {
  const query = window.location.hash.split("?")[1] ?? "";
  return new URLSearchParams(query).get("tab") === "settings" ? "settings" : "words";
}

/** 单词本独立窗口：单词列表与设置两个页签。 */
export function LibraryApp() {
  const { ready, user, settings } = useAppSession();
  const [tab, setTab] = useState<LibraryTab>(readInitialTab);

  useEffect(() => {
    return window.wordfloat.onLibraryTab((nextTab) => setTab(nextTab));
  }, []);

  return (
    <div className="library-screen">
      <header className="library-header">
        <div className="library-brand">
          <span className="brand-logo">W</span>
          <div>
            <h1>WordFloat</h1>
            <p>英语生词本</p>
          </div>
        </div>

        <nav className="library-nav">
          <button
            type="button"
            className={tab === "words" ? "active" : ""}
            onClick={() => setTab("words")}
          >
            <BookIcon /> 单词本
          </button>
          <button
            type="button"
            className={tab === "settings" ? "active" : ""}
            onClick={() => setTab("settings")}
          >
            <SettingsIcon /> 设置
          </button>
        </nav>

        <div className="library-header-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => void window.wordfloat.window.openStudy()}
          >
            <StudyIcon /> 学习
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => void window.wordfloat.window.showFloat()}
          >
            <MonitorIcon /> 打开悬浮窗
          </button>
        </div>
      </header>

      <main className="library-main">
        {!ready ? (
          <div className="empty-state">
            <span className="spinner large" />
            <p className="muted">正在加载…</p>
          </div>
        ) : !user && tab === "words" ? (
          <div className="library-auth-wrap">
            <div className="auth-hero">
              <h2>登录后开始积累</h2>
              <p className="muted">
                生词保存在你自己的服务端。还没有账号？直接注册即可，单词会按用户隔离。
              </p>
              <button type="button" className="link-btn" onClick={() => setTab("settings")}>
                先配置服务端地址
              </button>
            </div>
            <AuthForm onSuccess={() => setTab("words")} />
          </div>
        ) : tab === "words" ? (
          <WordsPanel />
        ) : (
          <SettingsPanel settings={settings} user={user} />
        )}
      </main>
    </div>
  );
}