import { useCallback, useEffect, useState, type FormEvent } from "react";
import type {
  AdminSession,
  AdminUserAiProviderListResponse,
  AuditListResponse,
  CreateAiProviderRequest,
  Group,
  GroupListResponse,
  GroupModelsResponse,
  AiModel,
  AiProvider,
} from "@wordfloat/contracts";
import { ApiError, query, request } from "./api";
import { UsersPage } from "./UsersPage";
import { GroupsPage } from "./GroupsPage";
import {
  Badge,
  Button,
  Checkbox,
  DateInput,
  EmptyState,
  Field,
  LoadingState,
  Notice,
  Pagination,
  Select,
  TextInput,
} from "./ui";

type Page = "users" | "groups" | "audit" | "ai";

const PAGE_TITLES: Record<Page, string> = {
  users: "用户",
  groups: "分组",
  audit: "审计日志",
  ai: "AI 管理",
};

export default function App() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState<Page>("users");

  useEffect(() => {
    void (async () => {
      try {
        const data = await request<AdminSession>("/api/admin/session");
        setSession(data);
      } catch {
        setSession(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const logout = async (): Promise<void> => {
    try {
      await request("/api/admin/session", { method: "DELETE" });
    } finally {
      setSession(null);
    }
  };

  if (loading) {
    return (
      <div className="screen-center">
        <LoadingState label="正在检查管理后台会话…" />
      </div>
    );
  }
  if (!session) {
    return <LoginScreen onLogin={setSession} />;
  }

  return (
    <div className="admin-screen">
      <header className="app-header">
        <div className="brand">
          <span className="brand-logo">W</span>
          <div>
            <strong>WordFloat</strong>
            <small>管理后台</small>
          </div>
        </div>
        <nav className="app-nav" aria-label="主导航">
          {(Object.keys(PAGE_TITLES) as Page[]).map((key) => (
            <button
              key={key}
              className={page === key ? "active" : ""}
              aria-current={page === key ? "page" : undefined}
              onClick={() => setPage(key)}
            >
              {PAGE_TITLES[key]}
            </button>
          ))}
        </nav>
        <div className="app-user">
          <span className="avatar avatar--sm" aria-hidden="true">
            {session.user.username.slice(0, 1).toUpperCase()}
          </span>
          <span className="app-user__name">{session.user.username}</span>
          <Button variant="ghost" size="sm" onClick={() => void logout()}>
            退出
          </Button>
        </div>
      </header>

      {session.user.mustChangePassword ? (
        <PasswordBanner
          csrf={session.csrfToken}
          onChange={() =>
            setSession({
              ...session,
              user: { ...session.user, mustChangePassword: false },
            })
          }
        />
      ) : null}

      <main className="admin-main">
        {page === "users" ? (
          <UsersPage session={session} csrf={session.csrfToken} />
        ) : page === "groups" ? (
          <GroupsPage csrf={session.csrfToken} />
        ) : page === "audit" ? (
          <AuditPage />
        ) : (
          <AiAdminPage csrf={session.csrfToken} />
        )}
      </main>
    </div>
  );
}

function LoginScreen({ onLogin }: { onLogin: (session: AdminSession) => void }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await request<AdminSession>("/api/admin/session", {
        method: "POST",
        body: { identifier: identifier.trim(), password },
      });
      onLogin(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "登录失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={(event) => void submit(event)}>
        <div className="brand login-brand">
          <span className="brand-logo">W</span>
          <div>
            <strong>WordFloat</strong>
            <small>管理后台</small>
          </div>
        </div>
        <div className="login-head">
          <h1>管理员登录</h1>
          <p>使用管理员账号登录。后台会话与桌面端登录互不影响。</p>
        </div>
        <div className="form-stack">
          <Field label="用户名或邮箱">
            <TextInput
              value={identifier}
              autoComplete="username"
              placeholder="输入管理员用户名或邮箱"
              onChange={(event) => setIdentifier(event.target.value)}
              required
            />
          </Field>
          <Field label="密码">
            <TextInput
              type="password"
              value={password}
              autoComplete="current-password"
              placeholder="输入密码"
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </Field>
        </div>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button variant="primary" type="submit" className="btn-block" disabled={busy}>
          {busy ? "登录中…" : "登录"}
        </Button>
        <p className="hint">连续失败 5 次会锁定 15 分钟。</p>
      </form>
      <p className="login-foot">WordFloat 管理后台 · 仅限授权管理员访问</p>
    </div>
  );
}

function PasswordBanner({ csrf, onChange }: { csrf: string; onChange: () => void }) {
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
    try {
      await request("/api/auth/password", {
        method: "POST",
        body: { currentPassword, newPassword },
        csrf,
      });
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "修改失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="password-banner">
      <div className="password-banner__text">
        <strong>当前使用的是临时密码</strong>
        <p className="muted">为了账号安全，请先设置一个新密码。</p>
      </div>
      <form onSubmit={(event) => void submit(event)}>
        <TextInput
          type="password"
          placeholder="当前密码"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          required
        />
        <TextInput
          type="password"
          placeholder="新密码（至少 8 位）"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          minLength={8}
          required
        />
        <TextInput
          type="password"
          placeholder="确认新密码"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          minLength={8}
          required
        />
        <Button variant="primary" size="sm" type="submit" disabled={busy}>
          {busy ? "保存中…" : "修改密码"}
        </Button>
      </form>
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </section>
  );
}

function AuditPage() {
  const [items, setItems] = useState<AuditListResponse["items"]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const data = await request<AuditListResponse>(
        `/api/admin/audit${query({
          actor,
          action,
          from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
          to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
          page,
          size: 30,
        })}`,
      );
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载审计日志失败");
    } finally {
      setLoading(false);
    }
  }, [actor, action, from, to, page]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / 30));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">审计日志</h1>
          <p className="page-sub">共 {total} 条记录 · 所有写操作自动记录，不可修改或删除</p>
        </div>
      </header>

      <div className="toolbar">
        <div className="toolbar-main">
          <TextInput
            className="toolbar-field"
            placeholder="操作人 ID"
            value={actor}
            aria-label="操作人 ID"
            onChange={(event) => {
              setActor(event.target.value.replace(/[^\d]/g, ""));
              setPage(1);
            }}
          />
          <TextInput
            className="toolbar-field"
            placeholder="动作，如 user.status"
            value={action}
            aria-label="动作"
            onChange={(event) => {
              setAction(event.target.value);
              setPage(1);
            }}
          />
          <div className="date-range">
            <DateInput
              value={from}
              placeholder="开始日期"
              onChange={(value) => {
                setFrom(value);
                setPage(1);
              }}
            />
            <span className="date-range__sep">至</span>
            <DateInput
              value={to}
              placeholder="结束日期"
              onChange={(value) => {
                setTo(value);
                setPage(1);
              }}
            />
          </div>
        </div>
      </div>

      {error ? (
        <Notice tone="danger" onClose={() => setError(null)}>
          {error}
        </Notice>
      ) : null}

      <div className="table-shell">
        {loading ? <div className="loading-bar" aria-hidden="true" /> : null}
        <table className="ui-table">
          <thead>
            <tr>
              <th className="col-time">时间</th>
              <th>操作人</th>
              <th>动作</th>
              <th>目标</th>
              <th>详情</th>
            </tr>
          </thead>
          <tbody>
            {items.map((entry) => (
              <tr key={entry.id}>
                <td className="col-time">{formatDateTime(entry.createdAt)}</td>
                <td>{entry.actorUsername ?? entry.actorUserId ?? "—"}</td>
                <td>
                  <code>{entry.action}</code>
                </td>
                <td className="muted">
                  {entry.targetType}
                  {entry.targetId ? ` #${entry.targetId}` : ""}
                </td>
                <td className="detail-cell">
                  {entry.detail == null ? "—" : JSON.stringify(entry.detail)}
                </td>
              </tr>
            ))}
            {items.length === 0 && !loading ? (
              <tr>
                <td colSpan={5}>
                  <EmptyState
                    title="没有审计记录"
                    description="调整操作人或动作筛选后再试。"
                  />
                </td>
              </tr>
            ) : null}
            {items.length === 0 && loading ? (
              <tr>
                <td colSpan={5}>
                  <LoadingState label="正在加载审计日志…" />
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="table-foot">
        <span className="muted">共 {total} 条记录</span>
        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </div>
    </div>
  );
}

function AiAdminPage({ csrf }: { csrf: string }) {
  const [providers, setProviders] = useState<AiProvider[]>([]);
  const [models, setModels] = useState<AiModel[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupModels, setGroupModels] = useState<Record<number, number[]>>({});
  const [userProviders, setUserProviders] = useState<
    AdminUserAiProviderListResponse["items"]
  >([]);
  const [providerForm, setProviderForm] = useState({
    name: "",
    baseUrl: "",
    apiKey: "",
    modelKey: "",
    displayName: "",
  });
  const [modelForm, setModelForm] = useState({
    providerId: "",
    modelKey: "",
    displayName: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const [providerData, modelData, groupData, userProviderData] = await Promise.all([
        request<{ items: AiProvider[] }>("/api/admin/ai/providers"),
        request<{ items: AiModel[] }>("/api/admin/ai/models"),
        request<GroupListResponse>("/api/admin/groups"),
        request<AdminUserAiProviderListResponse>("/api/admin/ai/user-providers"),
      ]);
      setProviders(providerData.items);
      setModels(modelData.items);
      setGroups(groupData.items);
      setUserProviders(userProviderData.items);
      const accessEntries = await Promise.all(
        groupData.items.map(async (group) => {
          const access = await request<GroupModelsResponse>(
            `/api/admin/groups/${group.id}/models`,
          );
          return [group.id, access.modelIds] as const;
        }),
      );
      setGroupModels(Object.fromEntries(accessEntries));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载 AI 配置失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createProvider = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body: CreateAiProviderRequest = {
        name: providerForm.name,
        baseUrl: providerForm.baseUrl,
        apiKey: providerForm.apiKey,
        models: providerForm.modelKey
          ? [
              {
                modelKey: providerForm.modelKey,
                displayName: providerForm.displayName || undefined,
              },
            ]
          : [],
      };
      await request("/api/admin/ai/providers", { method: "POST", body, csrf });
      setProviderForm({ name: "", baseUrl: "", apiKey: "", modelKey: "", displayName: "" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "创建供应商失败");
    } finally {
      setBusy(false);
    }
  };

  const updateProvider = async (provider: AiProvider, status: "enabled" | "disabled") => {
    setError(null);
    try {
      await request(`/api/admin/ai/providers/${provider.id}`, {
        method: "PATCH",
        body: { status },
        csrf,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "更新供应商失败");
    }
  };

  const deleteProvider = async (provider: AiProvider) => {
    if (!window.confirm(`确定删除平台供应商「${provider.name}」及其模型吗？`)) return;
    setError(null);
    try {
      await request(`/api/admin/ai/providers/${provider.id}`, { method: "DELETE", csrf });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "删除供应商失败");
    }
  };

  const editProvider = async (provider: AiProvider): Promise<void> => {
    const name = window.prompt("供应商名称", provider.name);
    if (name === null) return;
    const baseUrl = window.prompt("Base URL", provider.baseUrl);
    if (baseUrl === null) return;
    const apiKey = window.prompt("新的 API Key（留空不修改）", "");
    if (apiKey === null) return;
    setError(null);
    try {
      await request(`/api/admin/ai/providers/${provider.id}`, {
        method: "PATCH",
        csrf,
        body: {
          name: name.trim(),
          baseUrl: baseUrl.trim(),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        },
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "更新供应商失败");
    }
  };

  const createModel = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request("/api/admin/ai/models", {
        method: "POST",
        csrf,
        body: {
          providerId: Number(modelForm.providerId),
          modelKey: modelForm.modelKey,
          displayName: modelForm.displayName || undefined,
        },
      });
      setModelForm({ providerId: "", modelKey: "", displayName: "" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "创建模型失败");
    } finally {
      setBusy(false);
    }
  };

  const updateModel = async (model: AiModel, patch: Record<string, unknown>) => {
    setError(null);
    try {
      await request(`/api/admin/ai/models/${model.id}`, {
        method: "PATCH",
        body: patch,
        csrf,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "更新模型失败");
    }
  };

  const renameModel = async (model: AiModel): Promise<void> => {
    const displayName = window.prompt("模型显示名", model.displayName);
    if (displayName === null || !displayName.trim()) return;
    await updateModel(model, { displayName: displayName.trim() });
  };

  const deleteModel = async (model: AiModel) => {
    if (!window.confirm(`确定删除模型「${model.modelKey}」吗？`)) return;
    setError(null);
    try {
      await request(`/api/admin/ai/models/${model.id}`, { method: "DELETE", csrf });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "删除模型失败");
    }
  };

  const toggleGroupModel = (groupId: number, modelId: number): void => {
    setGroupModels((previous) => {
      const current = previous[groupId] ?? [];
      return {
        ...previous,
        [groupId]: current.includes(modelId)
          ? current.filter((id) => id !== modelId)
          : [...current, modelId],
      };
    });
  };

  const saveGroupModels = async (groupId: number): Promise<void> => {
    setError(null);
    try {
      await request(`/api/admin/groups/${groupId}/models`, {
        method: "PUT",
        body: { modelIds: groupModels[groupId] ?? [] },
        csrf,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "保存分组授权失败");
    }
  };

  const updateUserProvider = async (
    provider: AdminUserAiProviderListResponse["items"][number],
    status: "enabled" | "disabled",
  ): Promise<void> => {
    setError(null);
    try {
      await request(`/api/admin/ai/user-providers/${provider.id}`, {
        method: "PATCH",
        body: { status },
        csrf,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "更新用户供应商失败");
    }
  };

  const providerById = new Map(providers.map((provider) => [provider.id, provider]));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">AI 管理</h1>
          <p className="page-sub">
            平台供应商与模型、分组授权、用户自配供应商 · Key 只显示末 4 位
          </p>
        </div>
      </header>

      {error ? (
        <Notice tone="danger" onClose={() => setError(null)}>
          {error}
        </Notice>
      ) : null}

      <div className="split-grid">
        <form className="card form-card" onSubmit={(event) => void createProvider(event)}>
          <div className="card-head">
            <h2>新建平台供应商</h2>
            <p>Key 仅加密入库，接口只返回掩码。</p>
          </div>
          <div className="form-stack">
            <Field label="名称">
              <TextInput
                placeholder="例如 OpenAI 中转"
                value={providerForm.name}
                onChange={(event) =>
                  setProviderForm({ ...providerForm, name: event.target.value })
                }
                required
              />
            </Field>
            <Field label="Base URL">
              <TextInput
                placeholder="https://api.example.com/v1"
                value={providerForm.baseUrl}
                onChange={(event) =>
                  setProviderForm({ ...providerForm, baseUrl: event.target.value })
                }
                required
              />
            </Field>
            <Field label="API Key">
              <TextInput
                type="password"
                placeholder="只保存密文，不回显"
                value={providerForm.apiKey}
                onChange={(event) =>
                  setProviderForm({ ...providerForm, apiKey: event.target.value })
                }
                required
              />
            </Field>
            <div className="form-grid form-grid--compact">
              <Field label="首个模型 Key" hint="可选">
                <TextInput
                  placeholder="gpt-4o-mini"
                  value={providerForm.modelKey}
                  onChange={(event) =>
                    setProviderForm({ ...providerForm, modelKey: event.target.value })
                  }
                />
              </Field>
              <Field label="显示名" hint="可选">
                <TextInput
                  placeholder="GPT-4o mini"
                  value={providerForm.displayName}
                  onChange={(event) =>
                    setProviderForm({ ...providerForm, displayName: event.target.value })
                  }
                />
              </Field>
            </div>
          </div>
          <div className="form-actions">
            <Button variant="primary" type="submit" disabled={busy}>
              创建平台供应商
            </Button>
          </div>
        </form>

        <form className="card form-card" onSubmit={(event) => void createModel(event)}>
          <div className="card-head">
            <h2>新增平台模型</h2>
            <p>模型需授权到分组后，组内用户才可用。</p>
          </div>
          <div className="form-stack">
            <Field label="平台供应商">
              <Select
                value={modelForm.providerId}
                onChange={(event) =>
                  setModelForm({ ...modelForm, providerId: event.target.value })
                }
                required
              >
                <option value="">选择平台供应商</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="模型 Key">
              <TextInput
                placeholder="例如 gpt-4o-mini"
                value={modelForm.modelKey}
                onChange={(event) =>
                  setModelForm({ ...modelForm, modelKey: event.target.value })
                }
                required
              />
            </Field>
            <Field label="显示名" hint="可选">
              <TextInput
                placeholder="例如 GPT-4o mini"
                value={modelForm.displayName}
                onChange={(event) =>
                  setModelForm({ ...modelForm, displayName: event.target.value })
                }
              />
            </Field>
          </div>
          <div className="form-actions">
            <Button variant="primary" type="submit" disabled={busy || !modelForm.providerId}>
              新增模型
            </Button>
          </div>
        </form>
      </div>

      <section className="section">
        <div className="section-head">
          <h2>平台供应商</h2>
          <span className="muted">共 {providers.length} 个</span>
        </div>
        <div className="table-shell">
          <table className="ui-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>Base URL</th>
                <th>Key</th>
                <th className="col-status">状态</th>
                <th className="col-num num">模型数</th>
                <th className="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((provider) => (
                <tr key={provider.id}>
                  <td>
                    <strong>{provider.name}</strong>
                  </td>
                  <td className="muted">{provider.baseUrl}</td>
                  <td className="muted">{provider.keyHint}</td>
                  <td className="col-status">
                    <Badge tone={provider.status === "enabled" ? "success" : "danger"}>
                      {provider.status === "enabled" ? "启用" : "停用"}
                    </Badge>
                  </td>
                  <td className="col-num num">{provider.models.length}</td>
                  <td className="col-actions">
                    <div className="row-actions">
                      <Button variant="ghost" size="sm" onClick={() => void editProvider(provider)}>
                        编辑
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          void updateProvider(
                            provider,
                            provider.status === "enabled" ? "disabled" : "enabled",
                          )
                        }
                      >
                        {provider.status === "enabled" ? "停用" : "启用"}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => void deleteProvider(provider)}
                      >
                        删除
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {providers.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      title="还没有平台供应商"
                      description="使用左侧表单创建第一个平台供应商。"
                    />
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>平台模型</h2>
          <span className="muted">共 {models.length} 个</span>
        </div>
        <div className="table-shell">
          <table className="ui-table">
            <thead>
              <tr>
                <th>模型</th>
                <th>供应商</th>
                <th className="col-status">状态</th>
                <th>平台默认</th>
                <th className="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              {models.map((model) => (
                <tr key={model.id}>
                  <td>
                    <strong>{model.modelKey}</strong>
                    {model.displayName !== model.modelKey ? (
                      <span className="muted">（{model.displayName}）</span>
                    ) : null}
                  </td>
                  <td className="muted">{providerById.get(model.providerId)?.name ?? "—"}</td>
                  <td className="col-status">
                    <Badge tone={model.enabled ? "success" : "danger"}>
                      {model.enabled ? "启用" : "停用"}
                    </Badge>
                  </td>
                  <td>
                    {model.isPlatformDefault ? (
                      <Badge tone="accent">默认</Badge>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!model.enabled}
                        onClick={() => void updateModel(model, { isPlatformDefault: true })}
                      >
                        设为默认
                      </Button>
                    )}
                  </td>
                  <td className="col-actions">
                    <div className="row-actions">
                      <Button variant="ghost" size="sm" onClick={() => void renameModel(model)}>
                        重命名
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void updateModel(model, { enabled: !model.enabled })}
                      >
                        {model.enabled ? "停用" : "启用"}
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => void deleteModel(model)}>
                        删除
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {models.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      title="还没有平台模型"
                      description="先创建平台供应商，再添加模型并授权到分组。"
                    />
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>分组授权矩阵</h2>
          <span className="muted">勾选后点保存生效</span>
        </div>
        <div className="table-shell">
          <table className="ui-table">
            <thead>
              <tr>
                <th>分组</th>
                {models.map((model) => (
                  <th key={model.id}>{model.modelKey}</th>
                ))}
                <th className="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.id}>
                  <td>
                    <strong>{group.name}</strong>
                  </td>
                  {models.map((model) => (
                    <td key={model.id}>
                      <Checkbox
                        checked={(groupModels[group.id] ?? []).includes(model.id)}
                        onChange={() => toggleGroupModel(group.id, model.id)}
                        ariaLabel={`${group.name} 使用 ${model.modelKey}`}
                      />
                    </td>
                  ))}
                  <td className="col-actions">
                    <Button variant="ghost" size="sm" onClick={() => void saveGroupModels(group.id)}>
                      保存
                    </Button>
                  </td>
                </tr>
              ))}
              {groups.length === 0 ? (
                <tr>
                  <td colSpan={models.length + 2}>
                    <EmptyState title="还没有分组" description="先在「分组」页创建分组。" />
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>用户自配供应商</h2>
          <span className="muted">共 {userProviders.length} 个</span>
        </div>
        <div className="table-shell">
          <table className="ui-table">
            <thead>
              <tr>
                <th>用户</th>
                <th>供应商</th>
                <th>Key</th>
                <th className="col-num num">模型数</th>
                <th className="col-status">状态</th>
                <th className="col-actions">操作</th>
              </tr>
            </thead>
            <tbody>
              {userProviders.map((provider) => (
                <tr key={provider.id}>
                  <td>
                    {provider.ownerUsername ?? "—"}
                    <span className="muted"> {provider.ownerEmail}</span>
                  </td>
                  <td>{provider.name}</td>
                  <td className="muted">{provider.keyHint}</td>
                  <td className="col-num num">{provider.models.length}</td>
                  <td className="col-status">
                    <Badge tone={provider.status === "enabled" ? "success" : "danger"}>
                      {provider.status === "enabled" ? "启用" : "已禁用"}
                    </Badge>
                  </td>
                  <td className="col-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        void updateUserProvider(
                          provider,
                          provider.status === "enabled" ? "disabled" : "enabled",
                        )
                      }
                    >
                      {provider.status === "enabled" ? "禁用" : "启用"}
                    </Button>
                  </td>
                </tr>
              ))}
              {userProviders.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      title="还没有用户自配供应商"
                      description="用户在桌面端添加供应商后会出现在这里。"
                    />
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("zh-CN", { hour12: false });
}