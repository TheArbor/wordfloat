import type { AppConfig } from "../../config";
import { MockNewsSource } from "./mockNewsSource";
import type { NewsSource } from "./newsSource";
import { RssNewsSource } from "./rssNewsSource";

/** 新闻来源工厂：mock 模式完全离线，openai 模式走国内英文媒体 RSS。 */
export function createNewsSource(config: AppConfig): NewsSource {
  if (config.study.providerMode === "mock") {
    return new MockNewsSource();
  }
  return new RssNewsSource({
    feeds: config.news.feeds,
    timeoutMs: config.news.timeoutMs,
  });
}