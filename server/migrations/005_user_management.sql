-- 005: 用户安全与完整管理（token 版本、软删除、备注）

ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN deleted_at TEXT;
ALTER TABLE users ADD COLUMN remark TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_users_deleted ON users (deleted_at);
CREATE INDEX IF NOT EXISTS idx_users_created ON users (created_at);