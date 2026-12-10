import type { NewsReference } from "@wordfloat/contracts";

/** 新闻候选摘要（只有摘要，不含全文）。 */
export interface NewsCandidate {
  url: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
}

export function toNewsReference(candidate: NewsCandidate): NewsReference {
  return {
    url: candidate.url,
    title: candidate.title,
    source: candidate.source,
    publishedAt: candidate.publishedAt,
  };
}

/**
 * 新闻摘要来源契约。业务层不关心是 RSS、API 还是 mock。
 * topics 为空表示不按话题过滤；sinceDays 表示只看最近 N 天。
 */
export interface NewsSource {
  readonly name: string;
  fetch(topics: string[], sinceDays: number): Promise<NewsCandidate[]>;
}

export class NewsSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NewsSourceError";
  }
}