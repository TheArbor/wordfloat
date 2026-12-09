import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

export type DatabaseConnection = Database.Database;

/**
 * 打开 SQLite 连接。文件型数据库会自动创建父目录并开启 WAL，
 * 以便单机部署时获得更好的并发读能力。
 */
export function openDatabase(databasePath: string): DatabaseConnection {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }
  const db = new Database(databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  return db;
}

/** 迁移脚本目录：src/db 与 dist/db 向上两级都指向 server/migrations。 */
export function defaultMigrationsDir(): string {
  return path.resolve(__dirname, "../../migrations");
}

/**
 * 极简迁移器：按文件名顺序执行 migrations/*.sql，并写入 schema_migrations。
 * 每个迁移在独立事务中执行，失败即回滚，适合单机 SQLite 场景。
 */
export function migrateDatabase(
  db: DatabaseConnection,
  migrationsDir: string = defaultMigrationsDir(),
): string[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    db
      .prepare("SELECT name FROM schema_migrations")
      .all()
      .map((row) => (row as { name: string }).name),
  );

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const executed: string[] = [];
  const record = db.prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)");

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    const runMigration = db.transaction(() => {
      db.exec(sql);
      record.run(file, new Date().toISOString());
    });
    runMigration();
    executed.push(file);
  }
  return executed;
}