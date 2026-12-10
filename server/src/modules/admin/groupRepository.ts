import type { Group, GroupMember, UserRole, UserStatus } from "@wordfloat/contracts";
import type { DatabaseConnection } from "../../db/database";

export interface GroupRepository {
  list(): Group[];
  get(groupId: number): Group | null;
  create(name: string, description: string, createdAt: string): Group;
  update(groupId: number, patch: { name?: string; description?: string }): Group;
  delete(groupId: number): boolean;
  listMembers(groupId: number): GroupMember[];
  removeMembers(groupId: number, userIds: number[]): number;
  deleteWithReassign(groupId: number, targetGroupId: number): void;
}

interface GroupRow {
  id: number;
  name: string;
  description: string;
  created_at: string;
  member_count: number;
  model_count: number;
}

interface MemberRow {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

function toGroup(row: GroupRow): Group {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    memberCount: row.member_count,
    modelCount: row.model_count,
    createdAt: row.created_at,
  };
}

const SELECT_GROUP = `
  SELECT g.id, g.name, g.description, g.created_at,
         (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.deleted_at IS NULL) AS member_count,
         (SELECT COUNT(*) FROM group_model_access gma WHERE gma.group_id = g.id) AS model_count
  FROM groups g
`;

export class SqliteGroupRepository implements GroupRepository {
  constructor(private readonly db: DatabaseConnection) {}

  list(): Group[] {
    const rows = this.db
      .prepare(`${SELECT_GROUP} ORDER BY g.id ASC`)
      .all() as GroupRow[];
    return rows.map(toGroup);
  }

  get(groupId: number): Group | null {
    const row = this.db
      .prepare(`${SELECT_GROUP} WHERE g.id = ?`)
      .get(groupId) as GroupRow | undefined;
    return row ? toGroup(row) : null;
  }

  create(name: string, description: string, createdAt: string): Group {
    const result = this.db
      .prepare("INSERT INTO groups (name, description, created_at) VALUES (?, ?, ?)")
      .run(name, description, createdAt);
    const created = this.get(Number(result.lastInsertRowid));
    if (!created) throw new Error("分组写入后未找到记录");
    return created;
  }

  update(groupId: number, patch: { name?: string; description?: string }): Group {
    const sets: string[] = [];
    const params: Record<string, unknown> = { groupId };
    if (patch.name !== undefined) {
      sets.push("name = @name");
      params.name = patch.name;
    }
    if (patch.description !== undefined) {
      sets.push("description = @description");
      params.description = patch.description;
    }
    if (sets.length > 0) {
      this.db.prepare(`UPDATE groups SET ${sets.join(", ")} WHERE id = @groupId`).run(params);
    }
    const updated = this.get(groupId);
    if (!updated) throw new Error("分组更新后未找到记录");
    return updated;
  }

  delete(groupId: number): boolean {
    const result = this.db.prepare("DELETE FROM groups WHERE id = ?").run(groupId);
    return result.changes > 0;
  }

  listMembers(groupId: number): GroupMember[] {
    const rows = this.db
      .prepare(
        `SELECT id, username, email, role, status
         FROM users
         WHERE group_id = ? AND deleted_at IS NULL
         ORDER BY id ASC`,
      )
      .all(groupId) as MemberRow[];
    return rows;
  }

  removeMembers(groupId: number, userIds: number[]): number {
    if (userIds.length === 0) return 0;
    const placeholders = userIds.map(() => "?").join(",");
    const result = this.db
      .prepare(
        `UPDATE users SET group_id = NULL
         WHERE group_id = ? AND id IN (${placeholders})`,
      )
      .run(groupId, ...userIds);
    return result.changes;
  }

  deleteWithReassign(groupId: number, targetGroupId: number): void {
    const run = this.db.transaction(() => {
      this.db
        .prepare("UPDATE users SET group_id = ? WHERE group_id = ?")
        .run(targetGroupId, groupId);
      this.db.prepare("DELETE FROM groups WHERE id = ?").run(groupId);
    });
    run();
  }
}