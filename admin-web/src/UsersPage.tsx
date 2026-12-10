import { useCallback, useEffect, useState, type FormEvent } from "react";
import type {
  AdminSession,
  AdminUser,
  AdminUserDetail,
  AdminUserListResponse,
  Group,
  GroupListResponse,
  AdminCreateUserResponse,
} from "@wordfloat/contracts";
import { ApiError, query, request } from "./api";
import {
  Badge,
  Button,
  Checkbox,
  DateInput,
  EmptyState,
  Field,
  LoadingState,
  Modal,
  Notice,
  Pagination,
  SearchInput,
  Select,
  TextInput,
} from "./ui";

const PAGE_SIZE = 20;
type SortField = "created_at" | "last_login_at" | "word_count";

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("zh-CN", { hour12: false });
}

function startOfDayIso(value: string): string | undefined {
  return value ? new Date(`${value}T00:00:00`).toISOString() : undefined;
}

function endOfDayIso(value: string): string | undefined {
  return value ? new Date(`${value}T23:59:59.999`).toISOString() : undefined;
}

function toDateInput(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function suggestPassword(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const text = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "")
    .replace(/\//g, "")
    .replace(/=+$/, "");
  return `wf-${text.slice(0, 12)}`;
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 浏览器权限不可用时用户仍可手动选择
  }
}

export function UsersPage({ session, csrf }: { session: AdminSession; csrf: string }) {
  const [items, setItems] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [groups, setGroups] = useState<Group[]>([]);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [groupId, setGroupId] = useState("");
  const [hasProvider, setHasProvider] = useState("");
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [sort, setSort] = useState<SortField>("created_at");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [moreOpen, setMoreOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkAction, setBulkAction] = useState<"enable" | "disable" | "setGroup">("disable");
  const [bulkGroupId, setBulkGroupId] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailForm, setDetailForm] = useState({ username: "", email: "", remark: "" });
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    username: "",
    email: "",
    password: "",
    role: "user",
    groupId: "",
  });
  const [createResult, setCreateResult] = useState<AdminCreateUserResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [tempPassword, setTempPassword] = useState<{
    title: string;
    username: string;
    password: string;
  } | null>(null);

  const loadGroups = useCallback(async (): Promise<void> => {
    try {
      const data = await request<GroupListResponse>("/api/admin/groups");
      setGroups(data.items);
    } catch {
      // 分组加载失败不阻塞用户列表
    }
  }, []);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const data = await request<AdminUserListResponse>(
        `/api/admin/users${query({
          q,
          role,
          status,
          groupId,
          hasProvider,
          includeDeleted: includeDeleted ? "true" : "false",
          createdFrom: startOfDayIso(createdFrom),
          createdTo: endOfDayIso(createdTo),
          sort,
          order,
          page,
          size: PAGE_SIZE,
        })}`,
      );
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载用户失败");
    } finally {
      setLoading(false);
    }
  }, [
    q,
    role,
    status,
    groupId,
    hasProvider,
    includeDeleted,
    createdFrom,
    createdTo,
    sort,
    order,
    page,
  ]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const allSelected = items.length > 0 && items.every((item) => selected.includes(item.id));

  const toggleAll = (): void => {
    setSelected(allSelected ? [] : items.map((item) => item.id));
  };

  const toggleSort = (field: SortField): void => {
    if (sort === field) {
      setOrder((previous) => (previous === "asc" ? "desc" : "asc"));
    } else {
      setSort(field);
      setOrder("desc");
    }
    setPage(1);
  };

  const sortMark = (field: SortField): string => {
    if (sort !== field) return "";
    return order === "asc" ? "↑" : "↓";
  };

  const activeFilterCount =
    (role ? 1 : 0) +
    (status ? 1 : 0) +
    (groupId ? 1 : 0) +
    (hasProvider ? 1 : 0) +
    (includeDeleted ? 1 : 0) +
    (createdFrom || createdTo ? 1 : 0);

  const resetFilters = (): void => {
    setRole("");
    setStatus("");
    setGroupId("");
    setHasProvider("");
    setIncludeDeleted(false);
    setCreatedFrom("");
    setCreatedTo("");
    setPage(1);
  };

  const applyRecentRange = (days: number | null): void => {
    if (days === null) {
      setCreatedFrom("");
      setCreatedTo("");
    } else {
      const to = new Date();
      const from = new Date();
      from.setDate(from.getDate() - days + 1);
      setCreatedFrom(toDateInput(from));
      setCreatedTo(toDateInput(to));
    }
    setPage(1);
  };

  const openDetail = async (userId: number): Promise<void> => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const data = await request<AdminUserDetail>(`/api/admin/users/${userId}`);
      setDetail(data);
      setDetailForm({ username: data.username, email: data.email, remark: data.remark });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载用户详情失败");
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async (userId: number): Promise<void> => {
    const data = await request<AdminUserDetail>(`/api/admin/users/${userId}`);
    setDetail(data);
    setDetailForm({ username: data.username, email: data.email, remark: data.remark });
  };

  const patchUser = async (userId: number, patch: Record<string, unknown>): Promise<void> => {
    setDetailError(null);
    setError(null);
    setMessage(null);
    try {
      await request(`/api/admin/users/${userId}`, { method: "PATCH", body: patch, csrf });
      await refreshDetail(userId);
      await load();
      setMessage("已保存修改");
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : "更新失败");
    }
  };

  const saveProfile = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!detail) return;
    await patchUser(detail.id, {
      username: detailForm.username,
      email: detailForm.email,
      remark: detailForm.remark,
    });
  };

  const resetPassword = async (user: AdminUser | AdminUserDetail): Promise<void> => {
    if (!window.confirm(`确定重置 ${user.username} 的密码吗？`)) return;
    setDetailError(null);
    try {
      const data = await request<{ userId: number; tempPassword: string }>(
        `/api/admin/users/${user.id}/reset-password`,
        { method: "POST", csrf },
      );
      setTempPassword({
        title: "密码已重置",
        username: user.username,
        password: data.tempPassword,
      });
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : "重置失败");
    }
  };

  const forceLogout = async (user: AdminUser | AdminUserDetail): Promise<void> => {
    if (!window.confirm(`确定让 ${user.username} 的旧 token 立即失效吗？`)) return;
    setDetailError(null);
    try {
      await request(`/api/admin/users/${user.id}/force-logout`, { method: "POST", csrf });
      setMessage("已强制下线，旧 token 已失效");
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : "强制下线失败");
    }
  };

  const softDelete = async (user: AdminUser | AdminUserDetail): Promise<void> => {
    if (!window.confirm(`确定软删除 ${user.username} 吗？账号会禁用，数据保留。`)) return;
    setDetailError(null);
    try {
      await request(`/api/admin/users/${user.id}`, { method: "DELETE", csrf });
      setDetail(null);
      await load();
      setMessage("已软删除");
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : "删除失败");
    }
  };

  const openCreate = (): void => {
    setCreateForm({ username: "", email: "", password: "", role: "user", groupId: "" });
    setCreateError(null);
    setCreateOpen(true);
  };

  const createUser = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const data = await request<AdminCreateUserResponse>("/api/admin/users", {
        method: "POST",
        csrf,
        body: {
          username: createForm.username,
          email: createForm.email,
          ...(createForm.password ? { password: createForm.password } : {}),
          role: createForm.role,
          groupId: createForm.groupId ? Number(createForm.groupId) : undefined,
        },
      });
      setCopied(false);
      setCreateResult(data);
      setCreateOpen(false);
      await load();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "创建用户失败");
    } finally {
      setCreating(false);
    }
  };

  const applyBulk = async (): Promise<void> => {
    if (selected.length === 0) return;
    if (bulkAction === "setGroup" && !bulkGroupId) {
      setError("批量改分组需要选择目标分组");
      return;
    }
    setBulkBusy(true);
    setError(null);
    try {
      const data = await request<{ updated: number }>("/api/admin/users/bulk", {
        method: "POST",
        csrf,
        body: {
          userIds: selected,
          action: bulkAction,
          ...(bulkAction === "setGroup"
            ? { groupId: bulkGroupId ? Number(bulkGroupId) : null }
            : {}),
        },
      });
      setMessage(`批量操作完成，更新 ${data.updated} 个用户`);
      setSelected([]);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "批量操作失败");
    } finally {
      setBulkBusy(false);
    }
  };

  const exportCsv = async (): Promise<void> => {
    setError(null);
    try {
      const search = query({
        q,
        role,
        status,
        groupId,
        hasProvider,
        includeDeleted: includeDeleted ? "true" : "false",
        createdFrom: startOfDayIso(createdFrom),
        createdTo: endOfDayIso(createdTo),
      });
      const response = await fetch(`/api/admin/users/export${search}`, {
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error(`导出失败（HTTP ${response.status}）`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "wordfloat-users.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "导出失败");
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">用户管理</h1>
          <p className="page-sub">
            共 {total} 个用户 · 第 {page} / {totalPages} 页
          </p>
        </div>
        <div className="page-actions">
          <Button variant="ghost" onClick={() => void exportCsv()}>
            导出 CSV
          </Button>
          <Button variant="primary" onClick={openCreate}>
            + 新增用户
          </Button>
        </div>
      </header>

      <div className="toolbar">
        <div className="toolbar-main">
          <div className="toolbar-search">
            <SearchInput
              value={q}
              onChange={(value) => {
                setQ(value);
                setPage(1);
              }}
              placeholder="搜索用户名、邮箱或 ID"
            />
          </div>
          <div className="toolbar-filters">
            <Select
              value={role}
              aria-label="按角色筛选"
              onChange={(event) => {
                setRole(event.target.value);
                setPage(1);
              }}
            >
              <option value="">全部角色</option>
              <option value="admin">管理员</option>
              <option value="user">普通用户</option>
            </Select>
            <Select
              value={status}
              aria-label="按状态筛选"
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">全部状态</option>
              <option value="active">正常</option>
              <option value="disabled">已禁用</option>
            </Select>
            <Select
              value={groupId}
              aria-label="按分组筛选"
              onChange={(event) => {
                setGroupId(event.target.value);
                setPage(1);
              }}
            >
              <option value="">全部分组</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </Select>
            <Select
              value={hasProvider}
              aria-label="按 AI 供应商筛选"
              onChange={(event) => {
                setHasProvider(event.target.value);
                setPage(1);
              }}
            >
              <option value="">全部 AI 配置</option>
              <option value="true">已自配供应商</option>
              <option value="false">未自配供应商</option>
            </Select>
          </div>
          <Button
            variant="ghost"
            className="toolbar-more-btn"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((value) => !value)}
          >
            更多筛选
            {activeFilterCount > 0 ? <span className="ui-count">{activeFilterCount}</span> : null}
            <span className={`chev ${moreOpen ? "is-open" : ""}`} aria-hidden="true">
              ▾
            </span>
          </Button>
        </div>

        {moreOpen && (
          <div className="toolbar-more">
            <div className="filter-group">
              <span className="filter-label">注册时间</span>
              <div className="quick-ranges">
                <button onClick={() => applyRecentRange(7)}>近 7 天</button>
                <button onClick={() => applyRecentRange(30)}>近 30 天</button>
                <button onClick={() => applyRecentRange(null)}>全部</button>
              </div>
            </div>
            <div className="date-range">
              <DateInput
                value={createdFrom}
                placeholder="开始日期"
                onChange={(value) => {
                  setCreatedFrom(value);
                  setPage(1);
                }}
              />
              <span className="date-range__sep">至</span>
              <DateInput
                value={createdTo}
                placeholder="结束日期"
                onChange={(value) => {
                  setCreatedTo(value);
                  setPage(1);
                }}
              />
            </div>
            <Checkbox
              label="包含已删除用户"
              checked={includeDeleted}
              onChange={(checked) => {
                setIncludeDeleted(checked);
                setPage(1);
              }}
            />
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              重置筛选
            </Button>
          </div>
        )}
      </div>

      {message ? (
        <Notice tone="success" onClose={() => setMessage(null)}>
          {message}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="danger" onClose={() => setError(null)}>
          {error}
        </Notice>
      ) : null}

      {selected.length > 0 ? (
        <div className="bulk-bar">
          <span className="bulk-bar__count">已选 {selected.length} 个用户</span>
          <Select
            value={bulkAction}
            aria-label="批量操作"
            onChange={(event) => setBulkAction(event.target.value as typeof bulkAction)}
          >
            <option value="enable">批量启用</option>
            <option value="disable">批量禁用</option>
            <option value="setGroup">批量改分组</option>
          </Select>
          {bulkAction === "setGroup" ? (
            <Select
              value={bulkGroupId}
              aria-label="目标分组"
              onChange={(event) => setBulkGroupId(event.target.value)}
            >
              <option value="">选择分组</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </Select>
          ) : null}
          <Button variant="primary" size="sm" disabled={bulkBusy} onClick={() => void applyBulk()}>
            执行
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
            取消选择
          </Button>
        </div>
      ) : null}

      <div className="table-shell table-shell--wide">
        {loading ? <div className="loading-bar" aria-hidden="true" /> : null}
        <table className="ui-table">
          <thead>
            <tr>
              <th className="col-check">
                <Checkbox
                  checked={allSelected}
                  onChange={toggleAll}
                  ariaLabel="选择当前页全部用户"
                />
              </th>
              <th className="col-id num">ID</th>
              <th className="col-user">用户</th>
              <th className="col-role">角色</th>
              <th className="col-status">状态</th>
              <th className="col-group">分组</th>
              <th
                className={`col-num num ${sort === "word_count" ? "is-sorted" : ""}`}
                aria-sort={sort === "word_count" ? (order === "asc" ? "ascending" : "descending") : "none"}
              >
                <button className="th-sort" onClick={() => toggleSort("word_count")}>
                  词条 <span className="sort-mark">{sortMark("word_count")}</span>
                </button>
              </th>
              <th className="col-num num">已掌握</th>
              <th
                className={`col-time ${sort === "last_login_at" ? "is-sorted" : ""}`}
                aria-sort={sort === "last_login_at" ? (order === "asc" ? "ascending" : "descending") : "none"}
              >
                <button className="th-sort" onClick={() => toggleSort("last_login_at")}>
                  最后登录 <span className="sort-mark">{sortMark("last_login_at")}</span>
                </button>
              </th>
              <th
                className={`col-time ${sort === "created_at" ? "is-sorted" : ""}`}
                aria-sort={sort === "created_at" ? (order === "asc" ? "ascending" : "descending") : "none"}
              >
                <button className="th-sort" onClick={() => toggleSort("created_at")}>
                  注册时间 <span className="sort-mark">{sortMark("created_at")}</span>
                </button>
              </th>
              <th className="col-actions">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((user) => (
              <tr key={user.id} className={user.deletedAt ? "is-muted" : ""}>
                <td className="col-check">
                  <Checkbox
                    checked={selected.includes(user.id)}
                    onChange={(checked) =>
                      setSelected((previous) =>
                        checked ? [...previous, user.id] : previous.filter((id) => id !== user.id),
                      )
                    }
                    ariaLabel={`选择用户 ${user.username}`}
                  />
                </td>
                <td className="col-id num muted">{user.id}</td>
                <td className="col-user">
                  <div className="user-cell">
                    <span className="avatar avatar--sm" aria-hidden="true">
                      {user.username.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="user-cell__body">
                      <div className="user-cell__name">
                        <strong>{user.username}</strong>
                        {user.id === session.user.id ? <Badge tone="accent">自己</Badge> : null}
                        {user.deletedAt ? <Badge tone="danger">已删除</Badge> : null}
                        {user.mustChangePassword ? <Badge tone="warning">需改密</Badge> : null}
                      </div>
                      <span className="user-cell__email">{user.email}</span>
                    </div>
                  </div>
                </td>
                <td className="col-role">
                  {user.role === "admin" ? (
                    <Badge tone="accent">管理员</Badge>
                  ) : (
                    <span className="muted">普通用户</span>
                  )}
                </td>
                <td className="col-status">
                  <Badge tone={user.status === "active" ? "success" : "danger"}>
                    {user.status === "active" ? "正常" : "已禁用"}
                  </Badge>
                </td>
                <td className="col-group muted">{user.groupName ?? "—"}</td>
                <td className="col-num num">{user.wordCount}</td>
                <td className="col-num num">{user.masteredCount}</td>
                <td className="col-time">{formatDateTime(user.lastLoginAt)}</td>
                <td className="col-time">{formatDateTime(user.createdAt)}</td>
                <td className="col-actions">
                  <div className="row-actions">
                    <Button variant="ghost" size="sm" onClick={() => void openDetail(user.id)}>
                      详情
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={user.id === session.user.id || !!user.deletedAt}
                      onClick={() => void softDelete(user)}
                    >
                      软删
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 && !loading ? (
              <tr>
                <td colSpan={11}>
                  <EmptyState
                    title="没有匹配的用户"
                    description="调整搜索或筛选条件后再试。"
                    action={
                      activeFilterCount > 0 ? (
                        <Button variant="ghost" size="sm" onClick={resetFilters}>
                          清空筛选
                        </Button>
                      ) : null
                    }
                  />
                </td>
              </tr>
            ) : null}
            {items.length === 0 && loading ? (
              <tr>
                <td colSpan={11}>
                  <LoadingState label="正在加载用户…" />
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="table-foot">
        <span className="muted">共 {total} 个用户</span>
        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </div>

      {detailLoading ? (
        <div className="ui-overlay">
          <div className="ui-modal ui-modal--sm">
            <LoadingState label="正在加载用户详情…" />
          </div>
        </div>
      ) : null}

      {detail && !detailLoading ? (
        <UserDetailModal
          user={detail}
          groups={groups}
          isSelf={detail.id === session.user.id}
          error={detailError}
          form={detailForm}
          onClose={() => {
            setDetail(null);
            setDetailError(null);
          }}
          onFormChange={setDetailForm}
          onProfileSave={saveProfile}
          onPatch={(patch) => void patchUser(detail.id, patch)}
          onReset={() => void resetPassword(detail)}
          onForceLogout={() => void forceLogout(detail)}
          onDelete={() => void softDelete(detail)}
        />
      ) : null}

      {createOpen ? (
        <Modal
          title="新增用户"
          subtitle="账号创建后首次登录必须修改密码。"
          onClose={() => setCreateOpen(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>
                取消
              </Button>
              <Button
                variant="primary"
                type="submit"
                form="create-user-form"
                disabled={creating}
              >
                {creating ? "创建中…" : "创建用户"}
              </Button>
            </>
          }
        >
          <form id="create-user-form" onSubmit={(event) => void createUser(event)}>
            <div className="form-grid">
              <Field label="用户名" hint="2–32 个字符，大小写不敏感唯一">
                <TextInput
                  value={createForm.username}
                  autoComplete="off"
                  placeholder="例如 zhang.san"
                  onChange={(event) =>
                    setCreateForm({ ...createForm, username: event.target.value })
                  }
                  required
                />
              </Field>
              <Field label="邮箱" hint="用于登录，大小写不敏感唯一">
                <TextInput
                  type="email"
                  value={createForm.email}
                  autoComplete="off"
                  placeholder="name@example.com"
                  onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })}
                  required
                />
              </Field>
              <Field label="角色">
                <Select
                  value={createForm.role}
                  onChange={(event) => setCreateForm({ ...createForm, role: event.target.value })}
                >
                  <option value="user">普通用户</option>
                  <option value="admin">管理员</option>
                </Select>
              </Field>
              <Field label="分组">
                <Select
                  value={createForm.groupId}
                  onChange={(event) => setCreateForm({ ...createForm, groupId: event.target.value })}
                >
                  <option value="">未分组</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="初始密码"
                hint="留空则由服务端生成一次性临时密码"
                className="span-2"
              >
                <div className="input-row">
                  <TextInput
                    type="password"
                    value={createForm.password}
                    autoComplete="new-password"
                    placeholder="至少 8 位，可留空"
                    minLength={8}
                    onChange={(event) =>
                      setCreateForm({ ...createForm, password: event.target.value })
                    }
                  />
                  <Button
                    variant="ghost"
                    onClick={() => setCreateForm({ ...createForm, password: suggestPassword() })}
                  >
                    生成
                  </Button>
                </div>
              </Field>
            </div>
            {createError ? <Notice tone="danger">{createError}</Notice> : null}
          </form>
        </Modal>
      ) : null}

      {createResult ? (
        <Modal
          title="用户创建成功"
          subtitle="请把下面的登录信息交给用户。"
          size="sm"
          onClose={() => setCreateResult(null)}
          footer={
            <Button variant="primary" onClick={() => setCreateResult(null)}>
              我已记录
            </Button>
          }
        >
          <div className="credential-card">
            <div className="credential-row">
              <span>登录账号</span>
              <code>{createResult.user.username}</code>
            </div>
            {createResult.tempPassword ? (
              <div className="credential-row">
                <span>临时密码</span>
                <div className="copy-field">
                  <code>{createResult.tempPassword}</code>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      void copyText(createResult.tempPassword!);
                      setCopied(true);
                    }}
                  >
                    {copied ? "已复制" : "复制"}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
          <Notice tone="info">
            {createResult.tempPassword
              ? "临时密码只显示这一次，关闭后无法再次查看；首次登录必须修改密码。"
              : "已使用你设置的初始密码；首次登录仍必须修改密码。"}
          </Notice>
        </Modal>
      ) : null}

      {tempPassword ? (
        <Modal
          title={tempPassword.title}
          subtitle={`用户 ${tempPassword.username} 的旧密码与旧 token 均已失效。`}
          size="sm"
          onClose={() => setTempPassword(null)}
          footer={
            <Button variant="primary" onClick={() => setTempPassword(null)}>
              我已记录
            </Button>
          }
        >
          <div className="credential-card">
            <div className="credential-row">
              <span>临时密码</span>
              <div className="copy-field">
                <code>{tempPassword.password}</code>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void copyText(tempPassword.password)}
                >
                  复制
                </Button>
              </div>
            </div>
          </div>
          <Notice tone="info">用户下次登录后必须修改密码。</Notice>
        </Modal>
      ) : null}
    </div>
  );
}

function UserDetailModal(props: {
  user: AdminUserDetail;
  groups: Group[];
  form: { username: string; email: string; remark: string };
  isSelf: boolean;
  error: string | null;
  onClose: () => void;
  onFormChange: (form: { username: string; email: string; remark: string }) => void;
  onProfileSave: (event: FormEvent) => void;
  onPatch: (patch: Record<string, unknown>) => void;
  onReset: () => void;
  onForceLogout: () => void;
  onDelete: () => void;
}) {
  const { user, form, groups, isSelf, error } = props;
  return (
    <Modal
      title="用户详情"
      subtitle={`#${user.id} · 注册于 ${formatDateTime(user.createdAt)}`}
      size="lg"
      onClose={props.onClose}
      footer={
        <Button variant="ghost" onClick={props.onClose}>
          关闭
        </Button>
      }
    >
      <div className="detail-identity">
        <span className="avatar" aria-hidden="true">
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <div className="detail-identity__body">
          <h3>{user.username}</h3>
          <p>{user.email}</p>
        </div>
        <div className="detail-identity__badges">
          <Badge tone="accent">{user.role === "admin" ? "管理员" : "普通用户"}</Badge>
          <Badge tone={user.status === "active" ? "success" : "danger"}>
            {user.status === "active" ? "正常" : "已禁用"}
          </Badge>
          {user.deletedAt ? <Badge tone="danger">已软删除</Badge> : null}
          {user.mustChangePassword ? <Badge tone="warning">需改密</Badge> : null}
        </div>
      </div>

      {error ? (
        <Notice tone="danger">
          {error}
        </Notice>
      ) : null}

      <div className="stat-grid">
        <div className="stat">
          <span>词条</span>
          <strong>{user.wordCount}</strong>
        </div>
        <div className="stat">
          <span>已掌握</span>
          <strong>{user.masteredCount}</strong>
        </div>
        <div className="stat">
          <span>学习轮次</span>
          <strong>{user.sessionCount}</strong>
        </div>
        <div className="stat">
          <span>最近学习</span>
          <strong className="stat__text">{formatDateTime(user.lastStudyAt)}</strong>
        </div>
        <div className="stat">
          <span>最后登录</span>
          <strong className="stat__text">{formatDateTime(user.lastLoginAt)}</strong>
        </div>
        <div className="stat">
          <span>注册时间</span>
          <strong className="stat__text">{formatDateTime(user.createdAt)}</strong>
        </div>
      </div>

      <div className="detail-panels">
        <section className="detail-panel">
          <h4>AI 配置</h4>
          {user.aiConfig ? (
            <div className="ai-line">
              <div>
                <strong>{user.aiConfig.providerName}</strong>
                <span className="muted"> · {user.aiConfig.displayName}</span>
                <div className="muted small">{user.aiConfig.modelKey}</div>
              </div>
              <div className="ai-line__meta">
                <Badge tone={user.aiConfig.source === "platform" ? "info" : "neutral"}>
                  {user.aiConfig.source === "platform" ? "平台模型" : "自配供应商"}
                </Badge>
                <span className="muted small">Key {user.aiConfig.keyHint}</span>
              </div>
            </div>
          ) : (
            <p className="muted">未配置可用模型</p>
          )}
        </section>

        <section className="detail-panel">
          <h4>角色与分组</h4>
          <div className="form-grid form-grid--compact">
            <Field label="角色">
              <Select
                value={user.role}
                disabled={isSelf}
                onChange={(event) => props.onPatch({ role: event.target.value })}
              >
                <option value="user">普通用户</option>
                <option value="admin">管理员</option>
              </Select>
            </Field>
            <Field label="分组">
              <Select
                value={user.groupId ?? ""}
                onChange={(event) =>
                  props.onPatch({ groupId: event.target.value ? Number(event.target.value) : null })
                }
              >
                <option value="">未分组</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </section>
      </div>

      <form className="detail-panel" onSubmit={props.onProfileSave}>
        <h4>基本资料</h4>
        <div className="form-grid">
          <Field label="用户名">
            <TextInput
              value={form.username}
              onChange={(event) => props.onFormChange({ ...form, username: event.target.value })}
            />
          </Field>
          <Field label="邮箱">
            <TextInput
              type="email"
              value={form.email}
              onChange={(event) => props.onFormChange({ ...form, email: event.target.value })}
            />
          </Field>
          <Field label="内部备注" className="span-2" hint="仅管理后台可见，不对外展示">
            <TextInput
              value={form.remark}
              placeholder="例如：2026 春季班学员"
              onChange={(event) => props.onFormChange({ ...form, remark: event.target.value })}
            />
          </Field>
        </div>
        <div className="form-actions">
          <Button variant="primary" type="submit">
            保存资料
          </Button>
        </div>
      </form>

      <section className="detail-panel detail-panel--danger">
        <h4>账号操作</h4>
        <div className="detail-actions">
          <Button variant="ghost" onClick={props.onReset}>
            重置密码
          </Button>
          <Button variant="ghost" onClick={props.onForceLogout}>
            强制下线
          </Button>
          <Button
            variant={user.status === "active" ? "danger" : "ghost"}
            disabled={isSelf}
            onClick={() =>
              props.onPatch({ status: user.status === "active" ? "disabled" : "active" })
            }
          >
            {user.status === "active" ? "禁用账号" : "启用账号"}
          </Button>
          <Button variant="danger" disabled={isSelf} onClick={props.onDelete}>
            软删除
          </Button>
        </div>
        {isSelf ? (
          <p className="hint">不能修改自己的角色或状态，也不能删除自己。</p>
        ) : null}
      </section>
    </Modal>
  );
}