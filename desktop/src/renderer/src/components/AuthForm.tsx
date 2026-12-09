import { useState, type FormEvent } from "react";

interface AuthFormProps {
  compact?: boolean;
  onSuccess?: () => void;
}

type Tab = "login" | "register";

/** 登录 / 注册表单。token 不下发到渲染进程，成功后仅通过事件得知当前用户。 */
export function AuthForm({ compact = false, onSuccess }: AuthFormProps) {
  const [tab, setTab] = useState<Tab>("login");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchTab = (next: Tab): void => {
    setTab(next);
    setError(null);
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    const result =
      tab === "login"
        ? await window.wordfloat.auth.login({ identifier: identifier.trim(), password })
        : await window.wordfloat.auth.register({
            username: username.trim(),
            email: email.trim(),
            password,
          });

    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setPassword("");
    onSuccess?.();
  };

  return (
    <form className={`auth-form${compact ? " compact" : ""}`} onSubmit={(event) => void submit(event)}>
      <div className="auth-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "login"}
          className={tab === "login" ? "active" : ""}
          onClick={() => switchTab("login")}
        >
          登录
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "register"}
          className={tab === "register" ? "active" : ""}
          onClick={() => switchTab("register")}
        >
          注册
        </button>
      </div>

      <p className="auth-hint">
        {tab === "login" ? "登录后即可跨设备同步你的生词本" : "创建一个账号，单词会保存到你的云端词库"}
      </p>

      {tab === "login" ? (
        <label className="field">
          <span>用户名或邮箱</span>
          <input
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            placeholder="alice 或 alice@example.com"
            autoComplete="username"
            required
          />
        </label>
      ) : (
        <>
          <label className="field">
            <span>用户名</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="2-32 个字符"
              autoComplete="username"
              minLength={2}
              maxLength={32}
              required
            />
          </label>
          <label className="field">
            <span>邮箱</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>
        </>
      )}

      <label className="field">
        <span>密码</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={tab === "register" ? "至少 8 位" : "密码"}
          autoComplete={tab === "register" ? "new-password" : "current-password"}
          minLength={tab === "register" ? 8 : 1}
          required
        />
      </label>

      {error && <p className="form-error">{error}</p>}

      <button className="primary-btn" type="submit" disabled={busy}>
        {busy ? "请稍候…" : tab === "login" ? "登录" : "注册并登录"}
      </button>

      {compact && <p className="auth-footnote">登录状态会加密保存在本机，不会写入网页存储。</p>}
    </form>
  );
}