import type { User, UserRole, UserStatus } from "@wordfloat/contracts";
import type { DatabaseConnection } from "../../db/database";

export interface UserWithPassword extends User {
  passwordHash: string;
  deletedAt: string | null;
  remark: string;
}

export interface CreateUserInput {
  username: string;
  email: string;
  passwordHash: string;
  createdAt: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
}

export interface UpdateProfileInput {
  username?: string;
  email?: string;
  remark?: string;
}

/**
 * 用户存储契约。管理后台的列表/筛选查询在 AdminRepository 中，
 * 这里只提供认证与服务层需要的用户操作。
 */
export interface UserRepository {
  create(input: CreateUserInput): User;
  findByIdentifier(identifier: string): UserWithPassword | null;
  findById(userId: number): UserWithPassword | null;
  countUsers(): number;
  updateLastLogin(userId: number, at: string): void;
  updatePassword(userId: number, passwordHash: string, mustChangePassword: boolean): void;
  updateProfile(userId: number, input: UpdateProfileInput): void;
  promoteToAdmin(userId: number): void;
  bumpTokenVersion(userId: number): number;
  softDelete(userId: number, at: string): void;
}

interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  created_at: string;
  role: UserRole;
  status: UserStatus;
  must_change_password: number;
  token_version: number;
  deleted_at: string | null;
  remark: string;
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    createdAt: row.created_at,
    role: row.role,
    status: row.status,
    mustChangePassword: row.must_change_password === 1,
    tokenVersion: row.token_version,
  };
}

function toUserWithPassword(row: UserRow): UserWithPassword {
  return {
    ...toUser(row),
    passwordHash: row.password_hash,
    deletedAt: row.deleted_at,
    remark: row.remark,
  };
}

export class SqliteUserRepository implements UserRepository {
  constructor(private readonly db: DatabaseConnection) {}

  create(input: CreateUserInput): User {
    const result = this.db
      .prepare(
        `INSERT INTO users
           (username, email, password_hash, created_at, role, status, must_change_password)
         VALUES
           (@username, @email, @passwordHash, @createdAt, @role, @status, @mustChangePassword)`,
      )
      .run({
        ...input,
        mustChangePassword: input.mustChangePassword ? 1 : 0,
      });

    const row = this.db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(Number(result.lastInsertRowid)) as UserRow | undefined;
    if (!row) {
      throw new Error("用户写入后未找到记录");
    }
    return toUser(row);
  }

  findByIdentifier(identifier: string): UserWithPassword | null {
    const row = this.db
      .prepare(
        `SELECT * FROM users
         WHERE email = ? COLLATE NOCASE OR username = ? COLLATE NOCASE
         LIMIT 1`,
      )
      .get(identifier, identifier) as UserRow | undefined;
    return row ? toUserWithPassword(row) : null;
  }

  findById(userId: number): UserWithPassword | null {
    const row = this.db
      .prepare("SELECT * FROM users WHERE id = ? LIMIT 1")
      .get(userId) as UserRow | undefined;
    return row ? toUserWithPassword(row) : null;
  }

  countUsers(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM users").get() as {
      count: number;
    };
    return row.count;
  }

  updateLastLogin(userId: number, at: string): void {
    this.db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(at, userId);
  }

  updatePassword(userId: number, passwordHash: string, mustChangePassword: boolean): void {
    this.db
      .prepare(
        "UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?",
      )
      .run(passwordHash, mustChangePassword ? 1 : 0, userId);
  }

  updateProfile(userId: number, input: UpdateProfileInput): void {
    const sets: string[] = [];
    const params: Record<string, unknown> = { userId };
    if (input.username !== undefined) {
      sets.push("username = @username");
      params.username = input.username;
    }
    if (input.email !== undefined) {
      sets.push("email = @email");
      params.email = input.email.toLowerCase();
    }
    if (input.remark !== undefined) {
      sets.push("remark = @remark");
      params.remark = input.remark;
    }
    if (sets.length > 0) {
      this.db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = @userId`).run(params);
    }
  }

  promoteToAdmin(userId: number): void {
    this.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(userId);
  }

  bumpTokenVersion(userId: number): number {
    this.db
      .prepare("UPDATE users SET token_version = token_version + 1 WHERE id = ?")
      .run(userId);
    const row = this.db
      .prepare("SELECT token_version FROM users WHERE id = ?")
      .get(userId) as { token_version: number } | undefined;
    return row?.token_version ?? 0;
  }

  softDelete(userId: number, at: string): void {
    this.db
      .prepare(
        `UPDATE users
         SET deleted_at = ?, status = 'disabled', token_version = token_version + 1
         WHERE id = ?`,
      )
      .run(at, userId);
  }
}