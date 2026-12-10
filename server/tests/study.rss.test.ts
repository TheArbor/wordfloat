import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RssNewsSource } from "../src/modules/news/rssNewsSource";

const fixture = fs.readFileSync(
  path.join(__dirname, "fixtures", "cgtn-china.xml"),
  "utf8",
);

function makeSource(xml = fixture): RssNewsSource {
  return new RssNewsSource({
    feeds: ["https://www.cgtn.com/subscribe/rss/section/china.xml"],
    timeoutMs: 1000,
    fetchImpl: (async () =>
      new Response(xml, {
        status: 200,
        headers: { "content-type": "application/xml" },
      })) as typeof fetch,
  });
}

describe("RSS 解析（离线 fixture）", () => {
  it("解析标题、摘要、链接、来源与发布时间", async () => {
    const items = await makeSource().fetch([], 3650);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: "China builds a new wetland park",
      url: "https://www.cgtn.com/news/2026-12-09/wetland-park.html",
      source: "CGTN Test",
    });
    expect(items[0]?.summary).toContain("Local teams planted native grass");
    expect(items[0]?.summary).not.toContain("<b>");
    expect(items[0]?.publishedAt).toBe("2026-12-09T08:00:00.000Z");
  });

  it("按话题过滤，大小写不敏感", async () => {
    const items = await makeSource().fetch(["CHINA"], 3650);
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toContain("China");
  });

  it("无法解析的 XML 明确报错", async () => {
    await expect(makeSource("<html>not rss</html>").fetch([], 3650)).rejects.toThrow(
      /RSS/,
    );
  });
});