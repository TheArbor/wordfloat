import { useCallback, useEffect, useState, type FormEvent } from "react";
import type {
  Group,
  GroupListResponse,
  GroupMember,
  GroupMembersResponse,
} from "@wordfloat/contracts";
import { ApiError, request } from "./api";
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  Field,
  LoadingState,
  Modal,
  Notice,
  Select,
  TextInput,
} from "./ui";

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("zh-CN", { hour12: false });
}

export function GroupsPage({ csrf }: { csrf: string }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<Group | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "" });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [membersGroup, setMembersGroup] = useState<Group | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Group | null>(null);
  const [migrationTarget, setMigrationTarget] = useState("");

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const data = await request<GroupListResponse>("/api/admin/groups");
      setGroups(data.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载分组失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = (): void => {
    setEditing(null);
    setForm({ name: "", description: "" });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (group: Group): void => {
    setEditing(group);
    setForm({ name: group.name, description: group.description });
    setFormError(null);
    setFormOpen(true);
  };

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      if (editing) {
        await request(`/api/admin/groups/${editing.id}`, {
          method: "PATCH",
          body: form,
          csrf,
        });
        setMessage("分组已更新");
      } else {
        await request("/api/admin/groups", { method: "POST", body: form, csrf });
        setMessage("分组已创建");
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async (): Promise<void> => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      const path =
        deleteTarget.memberCount > 0
          ? `/api/admin/groups/${deleteTarget.id}?strategy=migrate&targetGroupId=${migrationTarget}`
          : `/api/admin/groups/${deleteTarget.id}`;
      await request(path, { method: "DELETE", csrf });
      setMessage("分组已删除");
      setDeleteTarget(null);
      setMigrationTarget("");
      if (membersGroup?.id === deleteTarget.id) setMembersGroup(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "删除失败");
    } finally {
      setBusy(false);
    }
  };

  const migrationCandidates = groups.filter((group) => group.id !== deleteTarget?.id);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">分组管理</h1>
          <p className="page-sub">
            共 {groups.length} 个分组 · 删除非空分组前必须迁移成员
          </p>
        </div>
        <div className="page-actions">
          <Button variant="primary" onClick={openCreate}>
            + 新建分组
          </Button>
        </div>
      </header>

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

      <div className="table-shell">
        {loading ? <div className="loading-bar" aria-hidden="true" /> : null}
        <table className="ui-table">
          <thead>
            <tr>
              <th className="col-group-name">分组</th>
              <th>描述</th>
              <th className="col-num num">成员</th>
              <th className="col-num num">可用模型</th>
              <th className="col-time">创建时间</th>
              <th className="col-actions">操作</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.id}>
                <td>
                  <strong>{group.name}</strong>
                </td>
                <td className="muted">{group.description || "—"}</td>
                <td className="col-num num">
                  {group.memberCount > 0 ? (
                    <Badge tone="info">{group.memberCount}</Badge>
                  ) : (
                    <span className="muted">0</span>
                  )}
                </td>
                <td className="col-num num">{group.modelCount}</td>
                <td className="col-time">{formatDate(group.createdAt)}</td>
                <td className="col-actions">
                  <div className="row-actions">
                    <Button variant="ghost" size="sm" onClick={() => setMembersGroup(group)}>
                      成员
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(group)}>
                      编辑
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setDeleteTarget(group);
                        setMigrationTarget("");
                      }}
                    >
                      删除
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {groups.length === 0 && !loading ? (
              <tr>
                <td colSpan={6}>
                  <EmptyState
                    title="还没有分组"
                    description="分组用于批量分配用户与平台模型授权。"
                    action={
                      <Button variant="primary" size="sm" onClick={openCreate}>
                        新建第一个分组
                      </Button>
                    }
                  />
                </td>
              </tr>
            ) : null}
            {groups.length === 0 && loading ? (
              <tr>
                <td colSpan={6}>
                  <LoadingState label="正在加载分组…" />
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="table-foot">
        <span className="muted">共 {groups.length} 个分组</span>
        <span className="hint">删除非空分组前必须先迁移成员</span>
      </div>

      {formOpen ? (
        <Modal
          title={editing ? "编辑分组" : "新建分组"}
          subtitle={editing ? `分组 #${editing.id}` : "分组名称需唯一。"}
          size="sm"
          onClose={() => setFormOpen(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setFormOpen(false)}>
                取消
              </Button>
              <Button variant="primary" type="submit" form="group-form" disabled={busy}>
                {editing ? "保存修改" : "创建分组"}
              </Button>
            </>
          }
        >
          <form id="group-form" onSubmit={(event) => void save(event)}>
            <div className="form-stack">
              <Field label="分组名称">
                <TextInput
                  value={form.name}
                  placeholder="例如：2026 春季班"
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  required
                />
              </Field>
              <Field label="描述" hint="可选，用于说明分组的用途">
                <TextInput
                  value={form.description}
                  placeholder="例如：每天 30 词，使用平台默认模型"
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                />
              </Field>
            </div>
            {formError ? <Notice tone="danger">{formError}</Notice> : null}
          </form>
        </Modal>
      ) : null}

      {membersGroup ? (
        <GroupMembersModal
          group={membersGroup}
          csrf={csrf}
          onClose={() => setMembersGroup(null)}
          onChanged={() => void load()}
        />
      ) : null}

      {deleteTarget ? (
        <Modal
          title="删除分组"
          subtitle={`「${deleteTarget.name}」`}
          size="sm"
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
                取消
              </Button>
              <Button
                variant="danger"
                disabled={busy || (deleteTarget.memberCount > 0 && !migrationTarget)}
                onClick={() => void confirmDelete()}
              >
                {deleteTarget.memberCount > 0 ? "迁移并删除" : "确认删除"}
              </Button>
            </>
          }
        >
          {deleteTarget.memberCount > 0 ? (
            <div className="form-stack">
              <Notice tone="danger">
                分组内还有 {deleteTarget.memberCount} 名成员。为避免误删，必须先把成员迁移到另一个分组。
              </Notice>
              <Field label="迁移到">
                <Select
                  value={migrationTarget}
                  onChange={(event) => setMigrationTarget(event.target.value)}
                >
                  <option value="">选择目标分组</option>
                  {migrationCandidates.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}（{group.memberCount} 人）
                    </option>
                  ))}
                </Select>
              </Field>
              {migrationCandidates.length === 0 ? (
                <p className="hint">没有其他分组可迁移，请先创建目标分组。</p>
              ) : null}
            </div>
          ) : (
            <Notice tone="info">该分组没有成员，删除后不可恢复。</Notice>
          )}
        </Modal>
      ) : null}
    </div>
  );
}

function GroupMembersModal(props: {
  group: Group;
  csrf: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const data = await request<GroupMembersResponse>(
        `/api/admin/groups/${props.group.id}/members`,
      );
      setMembers(data.items);
      setSelected([]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载成员失败");
    } finally {
      setLoading(false);
    }
  }, [props.group.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const allSelected = members.length > 0 && members.every((member) => selected.includes(member.id));

  const removeSelected = async (): Promise<void> => {
    if (selected.length === 0) return;
    if (!window.confirm(`确定从分组移出 ${selected.length} 名成员吗？`)) return;
    setBusy(true);
    setError(null);
    try {
      await request(`/api/admin/groups/${props.group.id}/members/remove`, {
        method: "POST",
        body: { userIds: selected },
        csrf: props.csrf,
      });
      await load();
      props.onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "移出失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`分组「${props.group.name}」成员`}
      subtitle={`共 ${members.length} 人 · 移出后成员变为未分组`}
      size="md"
      onClose={props.onClose}
      footer={
        <>
          <Button variant="ghost" onClick={props.onClose}>
            关闭
          </Button>
          <Button
            variant="danger"
            disabled={busy || selected.length === 0}
            onClick={() => void removeSelected()}
          >
            移出选中成员{selected.length > 0 ? `（${selected.length}）` : ""}
          </Button>
        </>
      }
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="table-shell table-shell--flush">
        <table className="ui-table">
          <thead>
            <tr>
              <th className="col-check">
                <Checkbox
                  checked={allSelected}
                  onChange={(checked) =>
                    setSelected(checked ? members.map((member) => member.id) : [])
                  }
                  ariaLabel="选择全部成员"
                />
              </th>
              <th className="col-id num">ID</th>
              <th>用户名</th>
              <th>邮箱</th>
              <th className="col-status">状态</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.id}>
                <td className="col-check">
                  <Checkbox
                    checked={selected.includes(member.id)}
                    onChange={(checked) =>
                      setSelected((previous) =>
                        checked
                          ? [...previous, member.id]
                          : previous.filter((id) => id !== member.id),
                      )
                    }
                    ariaLabel={`选择成员 ${member.username}`}
                  />
                </td>
                <td className="col-id num muted">{member.id}</td>
                <td>
                  <strong>{member.username}</strong>
                </td>
                <td className="muted">{member.email}</td>
                <td className="col-status">
                  <Badge tone={member.status === "active" ? "success" : "danger"}>
                    {member.status === "active" ? "正常" : "已禁用"}
                  </Badge>
                </td>
              </tr>
            ))}
            {members.length === 0 && !loading ? (
              <tr>
                <td colSpan={5}>
                  <EmptyState title="分组内没有成员" description="可在用户详情或批量操作中分配分组。" />
                </td>
              </tr>
            ) : null}
            {members.length === 0 && loading ? (
              <tr>
                <td colSpan={5}>
                  <LoadingState label="正在加载成员…" />
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}