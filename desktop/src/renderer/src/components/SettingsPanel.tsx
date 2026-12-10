import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import type { User } from "@wordfloat/contracts";
import type { AppSettings } from "../../../shared/desktopApi";
import { AiSettingsSection } from "./AiSettingsSection";
import { LogoutIcon, RefreshIcon } from "./Icons";

interface SettingsPanelProps {
  settings: AppSettings;
  user: User | null;
}

type Message = { kind: "ok" | "error"; text: string } | null;

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);
const KEY_NAMES: Record<string, string> = {
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Escape: "Esc",
  " ": "Space",
  Enter: "Enter",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Insert: "Insert",
};

/** 把浏览器键盘事件转换为 Electron accelerator。要求至少一个 Ctrl/Alt。 */
export function acceleratorFromEvent(event: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null;
  if (!event.ctrlKey && !event.altKey && !event.metaKey) return null;

  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push("CommandOrControl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");

  let key = KEY_NAMES[event.key] ?? event.key;
  if (key.length === 1) key = key.toUpperCase();

  const valid = /^([A-Z0-9]|F\d{1,2}|Up|Down|Left|Right|Space|Enter|Tab|Backspace|Delete|Home|End|PageUp|PageDown|Insert|Esc)$/.test(
    key,
  );
  if (!valid) return null;
  return [...parts, key].join("+");
}

function displayShortcut(accelerator: string): string {
  return accelerator
    .replace(/CommandOrControl/g, "Ctrl")
    .replace(/Super/g, "Win")
    .split("+")
    .join(" + ");
}

export function SettingsPanel({ settings, user }: SettingsPanelProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [capturing, setCapturing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]): void => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setMessage(null);
  };

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const result = await window.wordfloat.settings.update(form);
    setBusy(false);
    if (result.ok) {
      setForm(result.data);
      setMessage({ kind: "ok", text: "设置已保存" });
    } else {
      setMessage({ kind: "error", text: result.error.message });
    }
  };

  const test = async (): Promise<void> => {
    setTesting(true);
    setMessage(null);
    const startedAt = Date.now();
    const result = await window.wordfloat.settings.testConnection(form.serverUrl);
    setTesting(false);
    if (result.ok) {
      setMessage({
        kind: "ok",
        text: `连接成功：${result.data.service}，耗时 ${Date.now() - startedAt} ms`,
      });
    } else {
      setMessage({ kind: "error", text: result.error.message });
    }
  };

  const handleShortcutKey = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      setCapturing(false);
      event.currentTarget.blur();
      return;
    }
    const accelerator = acceleratorFromEvent(event.nativeEvent);
    if (!accelerator) return;
    event.preventDefault();
    update("shortcut", accelerator);
    setCapturing(false);
    event.currentTarget.blur();
  };

  const logout = (): void => {
    if (window.confirm("确定退出登录吗？")) {
      void window.wordfloat.auth.logout();
    }
  };

  return (
    <section className="panel settings-panel">
      <div className="panel-head">
        <div>
          <h2>设置</h2>
          <p className="muted">修改后点击「保存设置」生效</p>
        </div>
      </div>

      <form className="settings-form" onSubmit={(event) => void save(event)}>
        <div className="settings-group">
          <h3>服务端</h3>
          <label className="field">
            <span>服务端地址</span>
            <input
              value={form.serverUrl}
              onChange={(event) => update("serverUrl", event.target.value)}
              placeholder="http://127.0.0.1:3000"
              spellCheck={false}
            />
          </label>
          <p className="field-hint">
            桌面端不保存 AI Key，释义由你的服务端调用模型生成。修改地址后请确认服务已启动。
          </p>
          <button
            type="button"
            className="secondary-btn"
            disabled={testing}
            onClick={() => void test()}
          >
            {testing ? <span className="spinner" /> : <RefreshIcon />} 测试连接
          </button>
        </div>

        <div className="settings-group">
          <h3>悬浮窗</h3>
          <label className="field">
            <span>显示 / 隐藏快捷键</span>
            <input
              className="shortcut-input"
              readOnly
              value={capturing ? "请按下组合键（Esc 取消）…" : displayShortcut(form.shortcut)}
              onFocus={() => setCapturing(true)}
              onBlur={() => setCapturing(false)}
              onKeyDown={handleShortcutKey}
            />
          </label>
          <p className="field-hint">需要包含 Ctrl 或 Alt，例如 Ctrl + Alt + W。</p>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.hideOnBlur}
              onChange={(event) => update("hideOnBlur", event.target.checked)}
            />
            <span>失焦时自动隐藏悬浮窗</span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.launchAtLogin}
              onChange={(event) => update("launchAtLogin", event.target.checked)}
            />
            <span>开机自动启动</span>
          </label>
        </div>

        {message && (
          <p className={message.kind === "ok" ? "form-success" : "form-error"}>{message.text}</p>
        )}

        <div className="settings-actions">
          <button type="submit" className="primary-btn" disabled={busy}>
            {busy ? "保存中…" : "保存设置"}
          </button>
        </div>
      </form>

      <AiSettingsSection user={user} />

      {user && (
          <div className="settings-group account-group">
            <h3>账号</h3>
            <p className="muted">
              当前登录：{user.username}（{user.email}）
            </p>
            <button type="button" className="secondary-btn danger-text" onClick={logout}>
              <LogoutIcon /> 退出登录
            </button>
          </div>
        )}
    </section>
  );
}