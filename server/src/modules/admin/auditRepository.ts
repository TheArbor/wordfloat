import type { AuditEntry, AuditQuery } from "@wordfloat/contracts";
import type { DatabaseConnection } from "../../db/database";

export interface AuditLogInput {
  actorUserId: number;
  action: string;
  targetType: string;
  targetId: string | null;
  detail: unknown;
  createdAt: string;
}

export interface AuditRepository {
  write(input: AuditLogInput): void;
  list(query: AuditQuery): { items: AuditEntry[]; total: number };
}

interface AuditRow {
  id: number;
  actor_user_id: number | null;
  actor_username: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  detail_json: string | null;
  created_at: string;
}

function toAuditEntry(row: AuditRow): AuditEntry {
  let detail: unknown = null;
  if (row.detail_json) {
    try {
      detail = JSON.parse(row.detail_json);
    } catch {
      detail = row.detail_json;
    }
  }
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    actorUsername: row.actor_username,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    detail,
    createdAt: row.created_at,
  };
}

export class SqliteAuditRepository implements AuditRepository {
  constructor(private readonly db: DatabaseConnection) {}

  write(input: AuditLogInput): void {
    this.db
      .prepare(
        `INSERT INTO admin_audit_log
           (actor_user_id, action, target_type, target_id, detail_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.actorUserId,
        input.action,
        input.targetType,
        input.targetId,
        input.detail === null ? null : JSON.stringify(input.detail),
        input.createdAt,
      );
  }

  list(query: AuditQuery): { items: AuditEntry[]; total: number } {
    const conditions: string[] = [];
    const params: Record<string, unknown> = {};
    if (query.actor) {
      conditions.push("a.actor_user_id = @actor");
      params.actor = query.actor;
    }
    if (query.action) {
      conditions.push("a.action = @action");
      params.action = query.action;
    }
    if (query.from) {
      conditions.push("a.created_at >= @from");
      params.from = query.from;
    }
    if (query.to) {
      conditions.push("a.created_at <= @to");
      params.to = query.to;
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const total = this.db
      .prepare(`SELECT COUNT(*) AS count FROM admin_audit_log a ${where}`)
      .get(params) as { count: number };

    const rows = this.db
      .prepare(
        `SELECT a.id, a.actor_user_id, u.username AS actor_username, a.action,
                a.target_type, a.target_id, a.detail_json, a.created_at
         FROM admin_audit_log a
         LEFT JOIN users u ON u.id = a.actor_user_id
         ${where}
         ORDER BY a.id DESC
         LIMIT @limit OFFSET @offset`,
      )
      .all({
        ...params,
        limit: query.size,
        offset: (query.page - 1) * query.size,
      }) as AuditRow[];

    return { items: rows.map(toAuditEntry), total: total.count };
  }
}