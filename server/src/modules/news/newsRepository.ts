import type { DatabaseConnection } from "../../db/database";
import type { NewsCandidate } from "./newsSource";

export interface NewsRepository {
  upsert(items: NewsCandidate[], fetchedAtIso: string): void;
  listFresh(publishedSinceIso: string, fetchedAfterIso: string, limit: number): NewsCandidate[];
}

interface NewsRow {
  url: string;
  title: string;
  summary: string;
  source: string;
  published_at: string;
}

export class SqliteNewsRepository implements NewsRepository {
  constructor(private readonly db: DatabaseConnection) {}

  upsert(items: NewsCandidate[], fetchedAtIso: string): void {
    const statement = this.db.prepare(
      `INSERT INTO news_items (url, source, title, summary, published_at, fetched_at)
       VALUES (@url, @source, @title, @summary, @publishedAt, @fetchedAt)
       ON CONFLICT(url) DO UPDATE SET
         source = excluded.source,
         title = excluded.title,
         summary = excluded.summary,
         published_at = excluded.published_at,
         fetched_at = excluded.fetched_at`,
    );
    const run = this.db.transaction((rows: NewsCandidate[]) => {
      for (const item of rows) {
        statement.run({ ...item, fetchedAt: fetchedAtIso });
      }
    });
    run(items);
  }

  listFresh(publishedSinceIso: string, fetchedAfterIso: string, limit: number): NewsCandidate[] {
    const rows = this.db
      .prepare(
        `SELECT url, title, summary, source, published_at
         FROM news_items
         WHERE published_at >= ? AND fetched_at >= ?
         ORDER BY published_at DESC
         LIMIT ?`,
      )
      .all(publishedSinceIso, fetchedAfterIso, limit) as NewsRow[];
    return rows.map((row) => ({
      url: row.url,
      title: row.title,
      summary: row.summary,
      source: row.source,
      publishedAt: row.published_at,
    }));
  }
}