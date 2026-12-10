import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AiConsentResponse,
  AiProvider,
  AvailableAiModel,
  CreateAiProviderRequest,
  User,
} from "@wordfloat/contracts";

interface AiSettingsSectionProps {
  user: User | null;
}

/**
 * 设置 → AI：当前生效模型、我的/平台供应商、添加供应商、测试、导入、免责声明。
 */
export function AiSettingsSection({ user }: AiSettingsSectionProps) {
  const [models, setModels] = useState<AvailableAiModel[]>([]);
  const [providers, setProviders] = useState<AiProvider[]>([]);
  const [consent, setConsent] = useState<AiConsentResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [providerMessages, setProviderMessages] = useState<Record<number, string>>({});
  const [form, setForm] = useState({
    name: "",
    baseUrl: "",
    apiKey: "",
    modelKey: "",
    displayName: "",
  });
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentScrolled, setConsentScrolled] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const consentTextRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (): Promise<void> => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [modelResult, providerResult, consentResult] = await Promise.all([
        window.wordfloat.ai.models(),
        window.wordfloat.ai.providers(),
        window.wordfloat.ai.consent(),
      ]);
      if (!modelResult.ok) throw new Error(modelResult.error.message);
      if (!providerResult.ok) throw new Error(providerResult.error.message);
      if (!consentResult.ok) throw new Error(consentResult.error.message);
      setModels(modelResult.data.items);
      setProviders(providerResult.data.items);
      setConsent(consentResult.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载 AI 设置失败");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!consentOpen) return;
    const element = consentTextRef.current;
    if (!element) return;
    setConsentScrolled(element.scrollHeight <= element.clientHeight + 4);
    setConsentChecked(false);
  }, [consentOpen]);

  const selectedModel = useMemo(
    () => models.find((model) => model.isUserDefault) ?? null,
    [models],
  );
  const fallbackModel = useMemo(
    () => models.find((model) => model.providerScope === "platform") ?? null,
    [models],
  );
  const effectiveModel = selectedModel ?? fallbackModel;

  const updateDefault = async (value: string): Promise<void> => {
    setError(null);
    setMessage(null);
    const result = await window.wordfloat.ai.updateSettings(value ? Number(value) : null);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setMessage("默认模型已更新");
    await load();
  };

  const submitProvider = async (): Promise<void> => {
    if (!consent?.accepted) {
      setConsentOpen(true);
      return;
    }
    await createProvider();
  };

  const createProvider = async (): Promise<void> => {
    setError(null);
    setMessage(null);
    const input: CreateAiProviderRequest = {
      name: form.name.trim(),
      baseUrl: form.baseUrl.trim(),
      apiKey: form.apiKey,
      models: form.modelKey.trim()
        ? [
            {
              modelKey: form.modelKey.trim(),
              displayName: form.displayName.trim() || undefined,
            },
          ]
        : [],
    };
    const result = await window.wordfloat.ai.createProvider(input);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setForm({ name: "", baseUrl: "", apiKey: "", modelKey: "", displayName: "" });
    setMessage("供应商已添加");
    await load();
  };

  const acceptConsent = async (): Promise<void> => {
    if (!consent || !consentChecked || !consentScrolled) return;
    setError(null);
    const result = await window.wordfloat.ai.acceptConsent(consent.version);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setConsent(result.data);
    setConsentOpen(false);
    await createProvider();
  };

  const onConsentScroll = (): void => {
    const element = consentTextRef.current;
    if (!element) return;
    if (element.scrollHeight - element.scrollTop - element.clientHeight < 8) {
      setConsentScrolled(true);
    }
  };

  const testProvider = async (provider: AiProvider): Promise<void> => {
    setBusyId(provider.id);
    setError(null);
    const result = await window.wordfloat.ai.testProvider(provider.id);
    setBusyId(null);
    if (!result.ok) {
      setProviderMessages((previous) => ({
        ...previous,
        [provider.id]: result.error.message,
      }));
      return;
    }
    setProviderMessages((previous) => ({
      ...previous,
      [provider.id]: `${result.data.ok ? "✓" : "✗"} ${result.data.message}（${result.data.latencyMs}ms）`,
    }));
  };

  const importModels = async (provider: AiProvider): Promise<void> => {
    setBusyId(provider.id);
    setError(null);
    const result = await window.wordfloat.ai.importModels(provider.id);
    setBusyId(null);
    if (!result.ok) {
      setProviderMessages((previous) => ({
        ...previous,
        [provider.id]: result.error.message,
      }));
      return;
    }
    setProviderMessages((previous) => ({
      ...previous,
      [provider.id]: `导入 ${result.data.imported.length} 个模型，跳过 ${result.data.skipped} 个`,
    }));
    await load();
  };

  const toggleProvider = async (provider: AiProvider): Promise<void> => {
    setBusyId(provider.id);
    setError(null);
    const result = await window.wordfloat.ai.updateProvider(provider.id, {
      status: provider.status === "enabled" ? "disabled" : "enabled",
    });
    setBusyId(null);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    await load();
  };

  const deleteProvider = async (provider: AiProvider): Promise<void> => {
    if (!window.confirm(`确定删除供应商「${provider.name}」吗？`)) return;
    setBusyId(provider.id);
    setError(null);
    const result = await window.wordfloat.ai.deleteProvider(provider.id);
    setBusyId(null);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    await load();
  };

  if (!user) {
    return (
      <div className="settings-group">
        <h3>AI 模型</h3>
        <p className="muted">登录后可配置供应商和默认模型。</p>
      </div>
    );
  }

  return (
    <div className="settings-group ai-settings-group">
      <h3>AI 模型</h3>
      <p className="muted">
        一个账号只有一个统一默认模型；平台模型按分组授权，自配供应商同意免责声明后直接可用。
      </p>

      {error && <div className="error-banner">{error}</div>}
      {message && <div className="form-success">{message}</div>}
      {loading && <p className="muted">正在加载 AI 配置…</p>}

      <div className="ai-effective-card">
        <div>
          <span className="ai-label">当前生效模型</span>
          {effectiveModel ? (
            <strong>
              {effectiveModel.displayName}
              <span className="ai-model-key">{effectiveModel.modelKey}</span>
            </strong>
          ) : (
            <strong className="ai-missing">未配置可用模型</strong>
          )}
          {effectiveModel && (
            <p className="muted">
              {effectiveModel.providerName} ·{" "}
              {effectiveModel.providerScope === "platform" ? "平台授权" : "自配供应商"}
              {!selectedModel && effectiveModel.providerScope === "platform"
                ? " · 使用平台默认"
                : ""}
            </p>
          )}
        </div>
        <select
          value={selectedModel?.id ?? ""}
          onChange={(event) => void updateDefault(event.target.value)}
          disabled={models.length === 0}
        >
          <option value="">未选择（按平台默认回落）</option>
          {models.map((model) => (
            <option key={model.id} value={model.id}>
              {model.displayName} · {model.providerName}（
              {model.providerScope === "platform" ? "平台" : "自配"}）
            </option>
          ))}
        </select>
      </div>

      {models.length === 0 && (
        <div className="study-warning">
          当前没有可用模型。请添加自配供应商（需同意免责声明），或联系管理员为你的分组授权平台模型。
        </div>
      )}

      <div className="provider-list">
        {providers.map((provider) => (
          <div className="provider-row" key={provider.id}>
            <div className="provider-main">
              <div>
                <strong>{provider.name}</strong>
                <span className={`scope-tag ${provider.scope}`}>
                  {provider.scope === "platform" ? "平台" : "自配"}
                </span>
                <span className={`status-pill ${provider.status}`}>
                  {provider.status === "enabled" ? "启用" : "停用"}
                </span>
              </div>
              <p className="muted">{provider.baseUrl}</p>
              <p className="muted">
                Key：{provider.keyHint} · 模型：
                {provider.models.length > 0
                  ? provider.models.map((model) => model.modelKey).join("、")
                  : "无"}
              </p>
              {providerMessages[provider.id] && (
                <p className="provider-message">{providerMessages[provider.id]}</p>
              )}
            </div>
            {provider.scope === "self" && (
              <div className="provider-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={busyId === provider.id}
                  onClick={() => void testProvider(provider)}
                >
                  测试连接
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={busyId === provider.id}
                  onClick={() => void importModels(provider)}
                >
                  导入模型
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={busyId === provider.id}
                  onClick={() => void toggleProvider(provider)}
                >
                  {provider.status === "enabled" ? "停用" : "启用"}
                </button>
                <button
                  type="button"
                  className="secondary-btn danger-text"
                  disabled={busyId === provider.id}
                  onClick={() => void deleteProvider(provider)}
                >
                  删除
                </button>
              </div>
            )}
          </div>
        ))}
        {providers.length === 0 && <p className="muted">还没有可用的供应商。</p>}
      </div>

      <form
        className="ai-provider-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submitProvider();
        }}
      >
        <h4>添加供应商</h4>
        <div className="ai-form-row">
          <label className="field">
            <span>名称</span>
            <input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="我的供应商"
              required
            />
          </label>
          <label className="field">
            <span>Base URL</span>
            <input
              value={form.baseUrl}
              onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
              placeholder="https://api.example.com/v1"
              required
            />
          </label>
        </div>
        <label className="field">
          <span>API Key（只保存密文，接口只显示末 4 位）</span>
          <input
            type="password"
            value={form.apiKey}
            onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
            autoComplete="off"
            required
          />
        </label>
        <div className="ai-form-row">
          <label className="field">
            <span>模型 key（可选）</span>
            <input
              value={form.modelKey}
              onChange={(event) => setForm({ ...form, modelKey: event.target.value })}
              placeholder="gpt-4o-mini"
            />
          </label>
          <label className="field">
            <span>显示名（可选）</span>
            <input
              value={form.displayName}
              onChange={(event) => setForm({ ...form, displayName: event.target.value })}
              placeholder="OpenAI Mini"
            />
          </label>
        </div>
        <button className="primary-btn" type="submit">
          添加供应商
        </button>
        <p className="field-hint">
          平台模型只读；自配供应商需要先阅读并同意第三方供应商免责声明。
        </p>
      </form>

      {consentOpen && consent && (
        <div className="overlay" onClick={() => setConsentOpen(false)}>
          <div className="consent-modal" onClick={(event) => event.stopPropagation()}>
            <h3>第三方供应商免责声明</h3>
            <p className="muted">请滚动阅读到底部后勾选同意。</p>
            <div
              className="consent-text"
              ref={consentTextRef}
              onScroll={onConsentScroll}
            >
              {consent.text}
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={consentChecked}
                disabled={!consentScrolled}
                onChange={(event) => setConsentChecked(event.target.checked)}
              />
              <span>我已阅读并同意以上免责声明</span>
            </label>
            <div className="consent-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setConsentOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="primary-btn"
                disabled={!consentChecked || !consentScrolled}
                onClick={() => void acceptConsent()}
              >
                同意并继续
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}