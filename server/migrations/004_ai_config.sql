-- 004: 供应商 / 模型 / 分组授权 / 用户默认模型 / 免责声明

CREATE TABLE IF NOT EXISTS providers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id  INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  protocol       TEXT NOT NULL DEFAULT 'openai-compatible',
  base_url       TEXT NOT NULL,
  api_key_cipher TEXT NOT NULL,
  key_hint       TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'enabled',
  created_at     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_providers_owner ON providers (owner_user_id);

CREATE TABLE IF NOT EXISTS models (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id          INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  model_key            TEXT NOT NULL,
  display_name         TEXT NOT NULL,
  context_window       INTEGER,
  enabled              INTEGER NOT NULL DEFAULT 1,
  capabilities_json    TEXT NOT NULL DEFAULT '[]',
  is_platform_default  INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL,
  UNIQUE (provider_id, model_key)
);

CREATE INDEX IF NOT EXISTS idx_models_provider ON models (provider_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_models_one_platform_default
  ON models (is_platform_default) WHERE is_platform_default = 1;

CREATE TABLE IF NOT EXISTS user_ai_settings (
  user_id          INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_model_id INTEGER REFERENCES models(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS group_model_access (
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  model_id INTEGER NOT NULL REFERENCES models(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, model_id)
);

CREATE TABLE IF NOT EXISTS consent_records (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  version     TEXT NOT NULL,
  accepted_at TEXT NOT NULL,
  ip          TEXT,
  UNIQUE (user_id, kind, version)
);

CREATE INDEX IF NOT EXISTS idx_consent_user ON consent_records (user_id, kind);