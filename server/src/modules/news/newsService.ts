import { AppError, errorMessage } from "../../lib/errors";
import type { NewsRepository } from "./newsRepository";
import { NewsSourceError, type NewsCandidate, type NewsSource } from "./newsSource";

export interface NewsServiceOptions {
  cacheHours: number;
  sinceDays: number;
  now: () => Date;
}

/**
 * 新闻缓存服务：
 * - 24h 内缓存的摘要可直接复用；
 * - 缓存不足时拉取，拉取失败明确报错，不用过期缓存顶替；
 * - 按话题过滤（大小写不敏感）。
 */
export class NewsService {
  constructor(
    private readonly repository: NewsRepository,
    private readonly source: NewsSource,
    private readonly options: NewsServiceOptions,
  ) {}

  async getCandidates(topics: string[], minCount: number): Promise<NewsCandidate[]> {
    const cached = this.readFresh(topics);
    if (cached.length >= minCount) {
      return cached.slice(0, Math.max(minCount, 12));
    }

    try {
      const fetched = await this.source.fetch(topics, this.options.sinceDays);
      this.repository.upsert(fetched, this.options.now().toISOString());
    } catch (error) {
      const reason = error instanceof NewsSourceError ? error.message : errorMessage(error);
      throw new AppError(502, "NEWS_UNAVAILABLE", `新闻摘要获取失败：${reason}`);
    }

    const refreshed = this.readFresh(topics);
    if (refreshed.length < minCount) {
      throw new AppError(
        502,
        "NEWS_UNAVAILABLE",
        `可用的最近 ${this.options.sinceDays} 天新闻摘要不足（需要 ${minCount} 条，实际 ${refreshed.length} 条）`,
      );
    }
    return refreshed.slice(0, Math.max(minCount, 12));
  }

  private readFresh(topics: string[]): NewsCandidate[] {
    const now = this.options.now();
    const publishedSince = new Date(now.getTime() - this.options.sinceDays * 24 * 3600 * 1000);
    const fetchedAfter = new Date(now.getTime() - this.options.cacheHours * 3600 * 1000);
    const items = this.repository.listFresh(
      publishedSince.toISOString(),
      fetchedAfter.toISOString(),
      100,
    );

    const normalizedTopics = topics.map((topic) => topic.toLowerCase()).filter(Boolean);
    if (normalizedTopics.length === 0) return items;

    return items.filter((item) => {
      const text = `${item.title} ${item.summary}`.toLowerCase();
      return normalizedTopics.some((topic) => text.includes(topic));
    });
  }
}