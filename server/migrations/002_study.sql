-- 002: AI 辅助学习（掌握度、学习轮次、批改证据、新闻摘要缓存）

ALTER TABLE words ADD COLUMN mastery_state TEXT NOT NULL DEFAULT 'learning';
ALTER TABLE words ADD COLUMN correct_streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE words ADD COLUMN mastered_at TEXT;
ALTER TABLE words ADD COLUMN last_graded_at TEXT;

CREATE INDEX IF NOT EXISTS idx_words_user_mastery ON words (user_id, mastery_state);

-- 只存标题、摘要、链接、来源、发布时间，不存正文
CREATE TABLE IF NOT EXISTS news_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  url          TEXT NOT NULL UNIQUE,
  source       TEXT NOT NULL,
  title        TEXT NOT NULL,
  summary      TEXT NOT NULL,
  published_at TEXT NOT NULL,
  fetched_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_news_items_published ON news_items (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_items_fetched ON news_items (fetched_at DESC);

CREATE TABLE IF NOT EXISTS study_sessions (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status              TEXT NOT NULL DEFAULT 'active',
  created_at          TEXT NOT NULL,
  submitted_at        TEXT,
  graded_at           TEXT,
  score               REAL,
  new_mastered_count  INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_study_sessions_user ON study_sessions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS study_passages (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id         INTEGER NOT NULL REFERENCES study_sessions(id) ON DELETE CASCADE,
  position           INTEGER NOT NULL,
  kind               TEXT NOT NULL,
  text               TEXT NOT NULL,
  -- [{ "id": 12, "word": "resilient" }]
  target_words_json  TEXT NOT NULL,
  news_url           TEXT,
  news_title         TEXT,
  news_source        TEXT,
  news_published_at  TEXT,
  translation        TEXT,
  UNIQUE (session_id, position)
);

CREATE TABLE IF NOT EXISTS study_attempts (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id          INTEGER NOT NULL UNIQUE REFERENCES study_sessions(id) ON DELETE CASCADE,
  score               REAL NOT NULL,
  new_mastered_count  INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS word_judgments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id  INTEGER NOT NULL REFERENCES study_attempts(id) ON DELETE CASCADE,
  session_id  INTEGER NOT NULL REFERENCES study_sessions(id) ON DELETE CASCADE,
  material_id INTEGER NOT NULL,
  word_id     INTEGER REFERENCES words(id) ON DELETE SET NULL,
  word        TEXT NOT NULL,
  verdict     TEXT NOT NULL,
  evidence    TEXT NOT NULL,
  correction  TEXT NOT NULL,
  verified    INTEGER NOT NULL,
  state_after TEXT NOT NULL DEFAULT 'learning',
  streak_after INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_word_judgments_attempt ON word_judgments (attempt_id);