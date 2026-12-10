import { useState, type FormEvent } from "react";

/** 临时密码登录后的强制改密表单。 */
export function PasswordChangeForm({ onDone }: { onDone: () => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("两次输入的新密码不一致");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await window.wordfloat.auth.changePassword(currentPassword, newPassword);
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    onDone();
  };

  return (
    <form className="auth-form compact password-form" onSubmit={(event) => void submit(event)}>
      <h3>请设置新密码</h3>
      <p className="auth-hint">当前账号使用临时密码，修改后才能继续正常使用。</p>
      <label className="field">
        <span>当前密码</span>
        <input
          type="password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      <label className="field">
        <span>新密码（至少 8 位）</span>
        <input
          type="password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
      </label>
      <label className="field">
        <span>确认新密码</span>
        <input
          type="password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <button className="primary-btn" type="submit" disabled={busy}>
        {busy ? "保存中…" : "修改密码"}
      </button>
    </form>
  );
}