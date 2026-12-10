import type {
  AdminUpdateUserRequest,
  AdminUser,
  AdminUsersQuery,
  UserRole,
  UserStatus,
} from "@wordfloat/contracts";
import type { DatabaseConnection } from "../../db/database";

export interface AdminUserRepository {
  list(query: AdminUsersQuery): { items: AdminUser[]; total: number };
  listForExport(query: AdminUsersQuery): AdminUser[];
  get(userId: number): AdminUser | null;
  update(userId: number, patch: AdminUpdateUserRequest): AdminUser;
  countAdmins(): number;
}

interface AdminUserRow {
  id: number;
  username: string;
  email: string;
  created_at: string;
  role: UserRole;
  status: UserStatus;
  must_change_password: number;
  token_version: number;
  group_id: number | null;
  group_name: string | null;
  last_login_at: string | null;
  remark: string;
  deleted_at: string | null;
  word_count: number;
  mastered_count: number;
  session_count: number;
  last_study_at: string | null;
}

const SELECT_USER = `
  SELECT u.id, u.username, u.email, u.created_at, u.role, u.status,
         u.must_change_password, u.token_version, u.group_id, u.last_login_at,
         u.remark, u.deleted_at, g.name AS group_name,
         (SELECT COUNT(*) FROM words w WHERE w.user_id = u.id) AS word_count,
         (SELECT COUNT(*) FROM words w WHERE w.user_id = u.id AND w.mastery_state = 'mastered') AS mastered_count,
         (SELECT COUNT(*) FROM study_sessions s WHERE s.user_id = u.id AND s.status = 'graded') AS session_count,
         (SELECT MAX(s.graded_at) FROM study_sessions s WHERE s.user_id = u.id AND s.status = 'graded') AS last_study_at
  FROM users u
  LEFT JOIN groups g ON g.id = u.group_id
`;

function toAdminUser(row: AdminUserRow): AdminUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    createdAt: row.created_at,
    role: row.role,
    status: row.status,
    mustChangePassword: row.must_change_password === 1,
    tokenVersion: row.token_version,
    groupId: row.group_id,
    groupName: row.group_name,
    lastLoginAt: row.last_login_at,
    remark: row.remark,
    deletedAt: row.deleted_at,
    wordCount: row.word_count,
    masteredCount: row.mastered_count,
    sessionCount: row.session_count,
    lastStudyAt: row.last_study_at,
  };
}

const SORT_COLUMNS: Record<AdminUsersQuery["sort"], string> = {
  created_at: "u.created_at",
  last_login_at: "u.last_login_at",
  word_count: "word_count",
};

export class SqliteAdminUserRepository implements AdminUserRepository {
  constructor(private readonly db: DatabaseConnection) {}

  list(query: AdminUsersQuery): { items: AdminUser[]; total: number } {
    const { where, params } = this.buildWhere(query);
    const total = this.db
      .prepare(`SELECT COUNT(*) AS count FROM users u ${where}`)
      .get(params) as { count: number };
    const rows = this.db
      .prepare(
        `${SELECT_USER}
         ${where}
         ORDER BY ${SORT_COLUMNS[query.sort] ?? "u.created_at"} ${query.order === "asc" ? "ASC" : "DESC"}, u.id DESC
         LIMIT @limit OFFSET @offset`,
      )
      .all({
        ...params,
        limit: query.size,
        offset: (query.page - 1) * query.size,
      }) as AdminUserRow[];
    return { items: rows.map(toAdminUser), total: total.count };
  }

  listForExport(query: AdminUsersQuery): AdminUser[] {
    const { where, params } = this.buildWhere(query);
    const rows = this.db
      .prepare(
        `${SELECT_USER}
         ${where}
         ORDER BY u.id ASC`,
      )
      .all(params) as AdminUserRow[];
    return rows.map(toAdminUser);
  }

  get(userId: number): AdminUser | null {
    const row = this.db
      .prepare(`${SELECT_USER} WHERE u.id = ?`)
      .get(userId) as AdminUserRow | undefined;
    return row ? toAdminUser(row) : null;
  }

  update(userId: number, patch: AdminUpdateUserRequest): AdminUser {
    const sets: string[] = [];
    const params: Record<string, unknown> = { userId };
    if (patch.username !== undefined) {
      sets.push("username = @username");
      params.username = patch.username;
    }
    if (patch.email !== undefined) {
      sets.push("email = @email");
      params.email = patch.email.toLowerCase();
    }
    if (patch.remark !== undefined) {
      sets.push("remark = @remark");
      params.remark = patch.remark;
    }
    if (patch.role !== undefined) {
      sets.push("role = @role");
      params.role = patch.role;
    }
    if (patch.status !== undefined) {
      sets.push("status = @status");
      params.status = patch.status;
    }
    if (patch.groupId !== undefined) {
      sets.push("group_id = @groupId");
      params.groupId = patch.groupId;
    }
    if (sets.length > 0) {
      this.db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = @userId`).run(params);
    }
    const updated = this.get(userId);
    if (!updated) throw new Error("用户更新后未找到记录");
    return updated;
  }

  countAdmins(): number {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active' AND deleted_at IS NULL",
      )
      .get() as { count: number };
    return row.count;
  }

  private buildWhere(query: AdminUsersQuery): {
    where: string;
    params: Record<string, unknown>;
  } {
    const conditions: string[] = [];
    const params: Record<string, unknown> = {};
    if (query.includeDeleted !== "true") {
      conditions.push("u.deleted_at IS NULL");
    }
    if (query.q) {
      conditions.push(
        "(u.username LIKE @q ESCAPE '\\' OR u.email LIKE @q ESCAPE '\\' OR CAST(u.id AS TEXT) LIKE @q ESCAPE '\\')",
      );
      params.q = `%${escapeLike(query.q.toLowerCase())}%`;
    }
    if (query.role) {
      conditions.push("u.role = @role");
      params.role = query.role;
    }
    if (query.status) {
      conditions.push("u.status = @status");
      params.status = query.status;
    }
    if (query.groupId) {
      conditions.push("u.group_id = @groupId");
      params.groupId = query.groupId;
    }
    if (query.createdFrom) {
      conditions.push("u.created_at >= @createdFrom");
      params.createdFrom = query.createdFrom;
    }
    if (query.createdTo) {
      conditions.push("u.created_at <= @createdTo");
      params.createdTo = query.createdTo;
    }
    if (query.hasProvider === "true") {
      conditions.push("EXISTS (SELECT 1 FROM providers p WHERE p.owner_user_id = u.id)");
    } else if (query.hasProvider === "false") {
      conditions.push("NOT EXISTS (SELECT 1 FROM providers p WHERE p.owner_user_id = u.id)");
    }
    return {
      where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "",
      params,
    };
  }
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (char) => `\\${char}`);
}