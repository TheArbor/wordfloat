import { XMLParser } from "fast-xml-parser";
import { errorMessage } from "../../lib/errors";
import {
  NewsSourceError,
  type NewsCandidate,
  type NewsSource,
} from "./newsSource";

export interface RssNewsSourceOptions {
  feeds: string[];
  timeoutMs: number;
  /** 测试注入 */
  fetchImpl?: typeof fetch;
}

interface RssSourceOptionsInternal extends RssNewsSourceOptions {
  fetchImpl: typeof fetch;
}

/**
 * 国内可访问英文媒体的 RSS 适配器。
 * 只读取标题、摘要、链接、来源、发布时间，不抓取或保存全文。
 */
export class RssNewsSource implements NewsSource {
  readonly name = "rss-news";
  private readonly options: RssSourceOptionsInternal;

  constructor(options: RssNewsSourceOptions) {
    this.options = { ...options, fetchImpl: options.fetchImpl ?? fetch };
  }

  async fetch(topics: string[], sinceDays: number): Promise<NewsCandidate[]> {
    if (this.options.feeds.length === 0) {
      throw new NewsSourceError("未配置 NEWS_RSS_FEEDS");
    }

    const since = Date.now() - sinceDays * 24 * 3600 * 1000;
    const settled = await Promise.allSettled(
      this.options.feeds.map((feed) => this.fetchFeed(feed, topics, since)),
    );

    const items: NewsCandidate[] = [];
    const failures: string[] = [];
    settled.forEach((result, index) => {
      if (result.status === "fulfilled") {
        items.push(...result.value);
      } else {
        failures.push(`${this.options.feeds[index]}: ${errorMessage(result.reason)}`);
      }
    });

    if (items.length === 0) {
      throw new NewsSourceError(`所有 RSS 源均不可用：${failures.join("; ")}`);
    }

    const normalizedTopics = topics.map((topic) => topic.toLowerCase()).filter(Boolean);
    const filtered = normalizedTopics.length
      ? items.filter((item) => {
          const text = `${item.title} ${item.summary}`.toLowerCase();
          return normalizedTopics.some((topic) => text.includes(topic));
        })
      : items;

    return dedupeAndSort(filtered).slice(0, 80);
  }

  private async fetchFeed(
    feedUrl: string,
    topics: string[],
    since: number,
  ): Promise<NewsCandidate[]> {
    const response = await this.options.fetchImpl(feedUrl, {
      headers: {
        accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        "user-agent": "WordFloat/0.1 (English study; +https://github.com/TheArbor/wordfloat)",
      },
      signal: AbortSignal.timeout(this.options.timeoutMs),
    });
    if (!response.ok) {
      throw new NewsSourceError(`HTTP ${response.status}`);
    }

    const xml = await response.text();
    return parseRssFeed(xml, feedUrl, topics, since);
  }
}

function parseRssFeed(
  xml: string,
  feedUrl: string,
  topics: string[],
  since: number,
): NewsCandidate[] {
  let document: unknown;
  try {
    document = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@",
      parseTagValue: false,
      trimValues: true,
    }).parse(xml);
  } catch (error) {
    throw new NewsSourceError(`RSS XML 解析失败：${errorMessage(error)}`);
  }

  const root = asRecord(document);
  const rss = asRecord(root?.rss);
  const rdf = asRecord(root?.["rdf:RDF"]);
  const feed = asRecord(root?.feed);
  const channel = asRecord(rss?.channel ?? rdf?.channel ?? feed);
  if (!channel) {
    throw new NewsSourceError("RSS 中缺少 channel/feed");
  }

  const sourceName =
    textOf(channel.title) ||
    safeHostname(feedUrl) ||
    "unknown";
  const rawItems = asArray(channel.item ?? channel.entry ?? rdf?.item);
  const feedHost = safeHostname(feedUrl) ?? feedUrl;
  const normalizedTopics = topics.map((topic) => topic.toLowerCase()).filter(Boolean);
  const items: NewsCandidate[] = [];

  for (const raw of rawItems) {
    const item = asRecord(raw);
    if (!item) continue;

    const title = collapseWhitespace(textOf(item.title));
    if (!title) continue;

    const link = extractLink(item.link) || extractLink(item.id);
    if (!link) continue;
    const url = resolveUrl(link, feedHost);
    if (!url) continue;

    const published = new Date(
      textOf(item.pubDate ?? item.published ?? item.updated ?? item["dc:date"]),
    );
    if (Number.isNaN(published.getTime()) || published.getTime() < since) continue;

    const summary = collapseWhitespace(
      stripHtml(textOf(item.description ?? item.summary)) || title,
    ).slice(0, 600);

    if (normalizedTopics.length > 0) {
      const text = `${title} ${summary}`.toLowerCase();
      if (!normalizedTopics.some((topic) => text.includes(topic))) continue;
    }

    items.push({
      url,
      title,
      summary,
      source: sourceName,
      publishedAt: published.toISOString(),
    });
  }
  return items;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return [];
  return [value];
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return textOf(value[0]);
  const record = asRecord(value);
  if (record) {
    if ("#text" in record) return textOf(record["#text"]);
    if ("value" in record) return textOf(record.value);
  }
  return "";
}

function extractLink(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    for (const entry of value) {
      const candidate = extractLink(entry);
      if (candidate) return candidate;
    }
    return "";
  }
  const record = asRecord(value);
  if (!record) return "";
  if ("@href" in record) return String(record["@href"]).trim();
  return textOf(record);
}

function resolveUrl(link: string, feedHost: string): string | null {
  try {
    return new URL(link, `https://${feedHost}`).toString();
  } catch {
    return null;
  }
}

function safeHostname(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function stripHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

function collapseWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

function dedupeAndSort(items: NewsCandidate[]): NewsCandidate[] {
  const byUrl = new Map<string, NewsCandidate>();
  for (const item of items) {
    const existing = byUrl.get(item.url);
    if (!existing || item.summary.length > existing.summary.length) {
      byUrl.set(item.url, item);
    }
  }
  return [...byUrl.values()].sort(
    (left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt),
  );
}