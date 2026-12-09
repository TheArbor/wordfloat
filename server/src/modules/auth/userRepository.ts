import type { User } from "@wordfloat/contracts";
import type { DatabaseConnection } from "../../db/database";

export interface UserWithPassword extends User {
  passwordHash: string;
}

export interface CreateUserInput {
  username: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

/**
 * 用户存储契约。业务层只依赖该接口，测试可替换为内存实现。
 */
export interface UserRepository {
  create(input: CreateUserInput): User;
  findByIdentifier(identifier: string): UserWithPassword | null;
}

interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  created_at: string;
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    createdAt: row.created_at,
  };
}

export class SqliteUserRepository implements UserRepository {
  constructor(private readonly db: DatabaseConnection) {}

  create(input: CreateUserInput): User {
    const result = this.db
      .prepare(
        `INSERT INTO users (username, email, password_hash, created_at)
         VALUES (@username, @email, @passwordHash, @createdAt)`,
      )
      .run(input);

    const row = this.db
      .prepare("SELECT id, username, email, password_hash, created_at FROM users WHERE id = ?")
      .get(Number(result.lastInsertRowid)) as UserRow | undefined;
    if (!row) {
      throw new Error("用户写入后未找到记录");
    }
    return toUser(row);
  }

  findByIdentifier(identifier: string): UserWithPassword | null {
    const row = this.db
      .prepare(
        `SELECT id, username, email, password_hash, created_at
         FROM users
         WHERE email = ? COLLATE NOCASE OR username = ? COLLATE NOCASE
         LIMIT 1`,
      )
      .get(identifier, identifier) as UserRow | undefined;
    if (!row) return null;
    return { ...toUser(row), passwordHash: row.password_hash };
  }
}