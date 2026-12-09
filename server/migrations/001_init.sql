CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL COLLATE NOCASE UNIQUE,
  email         TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS words (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word            TEXT NOT NULL,
  normalized_word TEXT NOT NULL,
  phonetic        TEXT NOT NULL DEFAULT '',
  meanings_json   TEXT NOT NULL,
  examples_json   TEXT NOT NULL,
  mnemonic        TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL,
  UNIQUE (user_id, normalized_word)
);

CREATE INDEX IF NOT EXISTS idx_words_user_created
  ON words (user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_words_user_word
  ON words (user_id, normalized_word);