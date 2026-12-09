import type {
  Example,
  ListWordsQuery,
  Meaning,
  WordDefinition,
  WordRecord,
  WordSummary,
} from "@wordfloat/contracts";
import type { DatabaseConnection } from "../../db/database";

export interface ListWordsResult {
  items: WordSummary[];
  total: number;
}

/**
 * 单词存储契约：所有查询都强制携带 userId，避免越权访问。
 */
export interface WordRepository {
  findByUserAndWord(userId: number, normalizedWord: string): WordRecord | null;
  findById(userId: number, id: number): WordRecord | null;
  insert(userId: number, definition: WordDefinition, normalizedWord: string, createdAt: string): WordRecord;
  list(userId: number, query: Required<Pick<ListWordsQuery, "page" | "size">> & { q?: string }): ListWordsResult;
  remove(userId: number, id: number): boolean;
}

interface WordRow {
  id: number;
  word: string;
  normalized_word: string;
  phonetic: string;
  meanings_json: string;
  examples_json: string;
  mnemonic: string;
  created_at: string;
}

function parseJson<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

function toWordRecord(row: WordRow): WordRecord {
  return {
    id: row.id,
    word: row.word,
    phonetic: row.phonetic,
    meanings: parseJson<Meaning[]>(row.meanings_json, []),
    examples: parseJson<Example[]>(row.examples_json, []),
    mnemonic: row.mnemonic,
    createdAt: row.created_at,
  };
}

function toWordSummary(row: WordRow): WordSummary {
  const meanings = parseJson<Meaning[]>(row.meanings_json, []);
  return {
    id: row.id,
    word: row.word,
    phonetic: row.phonetic,
    brief: meanings[0]?.translation ?? "",
    createdAt: row.created_at,
  };
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export class SqliteWordRepository implements WordRepository {
  constructor(private readonly db: DatabaseConnection) {}

  findByUserAndWord(userId: number, normalizedWord: string): WordRecord | null {
    const row = this.db
      .prepare("SELECT * FROM words WHERE user_id = ? AND normalized_word = ? LIMIT 1")
      .get(userId, normalizedWord) as WordRow | undefined;
    return row ? toWordRecord(row) : null;
  }

  findById(userId: number, id: number): WordRecord | null {
    const row = this.db
      .prepare("SELECT * FROM words WHERE user_id = ? AND id = ? LIMIT 1")
      .get(userId, id) as WordRow | undefined;
    return row ? toWordRecord(row) : null;
  }

  insert(
    userId: number,
    definition: WordDefinition,
    normalizedWord: string,
    createdAt: string,
  ): WordRecord {
    const result = this.db
      .prepare(
        `INSERT INTO words
           (user_id, word, normalized_word, phonetic, meanings_json, examples_json, mnemonic, created_at)
         VALUES
           (@userId, @word, @normalizedWord, @phonetic, @meaningsJson, @examplesJson, @mnemonic, @createdAt)`,
      )
      .run({
        userId,
        word: definition.word,
        normalizedWord,
        phonetic: definition.phonetic,
        meaningsJson: JSON.stringify(definition.meanings),
        examplesJson: JSON.stringify(definition.examples),
        mnemonic: definition.mnemonic,
        createdAt,
      });

    const created = this.findById(userId, Number(result.lastInsertRowid));
    if (!created) {
      throw new Error("单词写入后未找到记录");
    }
    return created;
  }

  list(
    userId: number,
    query: Required<Pick<ListWordsQuery, "page" | "size">> & { q?: string },
  ): ListWordsResult {
    const conditions = ["user_id = @userId"];
    const params: Record<string, unknown> = { userId };
    if (query.q) {
      conditions.push("word LIKE @like ESCAPE '\\'");
      params.like = `%${escapeLike(query.q.toLowerCase())}%`;
    }
    const where = conditions.join(" AND ");

    const totalRow = this.db
      .prepare(`SELECT COUNT(*) AS count FROM words WHERE ${where}`)
      .get(params) as { count: number };

    const rows = this.db
      .prepare(
        `SELECT * FROM words
         WHERE ${where}
         ORDER BY created_at DESC, id DESC
         LIMIT @limit OFFSET @offset`,
      )
      .all({
        ...params,
        limit: query.size,
        offset: (query.page - 1) * query.size,
      }) as WordRow[];

    return {
      items: rows.map(toWordSummary),
      total: totalRow.count,
    };
  }

  remove(userId: number, id: number): boolean {
    const result = this.db
      .prepare("DELETE FROM words WHERE user_id = ? AND id = ?")
      .run(userId, id);
    return result.changes > 0;
  }
}