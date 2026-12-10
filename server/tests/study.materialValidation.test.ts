import { describe, expect, it } from "vitest";
import type { NewsCandidate } from "../src/modules/news/newsSource";
import type {
  StudyMaterialAssignment,
  StudyMaterialRequest,
} from "../src/modules/ai/studyMaterialProvider";
import { MockStudyMaterialProvider } from "../src/modules/ai/mockStudyMaterialProvider";
import {
  containsWordForm,
  validateStudyMaterialPlan,
} from "../src/modules/study/materialValidation";

function makeRequest(): StudyMaterialRequest {
  const words = Array.from({ length: 20 }, (_, index) => `term${index}`);
  const news: NewsCandidate[] = Array.from({ length: 7 }, (_, index) => ({
    url: `https://news.example/${index}`,
    title: `Test story ${index}`,
    summary: "A short summary for material validation tests.",
    source: "Test Source",
    publishedAt: "2026-12-09T00:00:00.000Z",
  }));

  const assignments: StudyMaterialAssignment[] = [];
  let cursor = 0;
  for (let index = 0; index < 5; index += 1) {
    assignments.push({
      position: index,
      kind: "sentence",
      targetWords: words.slice(cursor, cursor + 2),
      news: news[index]!,
    });
    cursor += 2;
  }
  for (let index = 0; index < 2; index += 1) {
    assignments.push({
      position: 5 + index,
      kind: "passage",
      targetWords: words.slice(cursor, cursor + 5),
      news: news[5 + index]!,
    });
    cursor += 5;
  }
  return { assignments };
}

describe("学习材料确定性校验", () => {
  it("mock 生成的材料通过长度、密度与目标词包含校验", async () => {
    const request = makeRequest();
    const materials = await new MockStudyMaterialProvider().generate(1, request);
    expect(validateStudyMaterialPlan(request, materials)).toEqual([]);
  });

  it("短文过短、来源不一致、目标词被替换都会报错", async () => {
    const request = makeRequest();
    const materials = await new MockStudyMaterialProvider().generate(1, request);

    const broken = materials.map((material) => ({ ...material }));
    broken[5] = { ...broken[5]!, text: "Too short." };
    broken[0] = { ...broken[0]!, newsUrl: "https://wrong.example/news" };
    broken[1] = { ...broken[1]!, targetWords: ["different", "words"] };

    const issues = validateStudyMaterialPlan(request, broken);
    const codes = issues.map((issue) => issue.code);
    expect(codes).toContain("passage_length");
    expect(codes).toContain("target_missing");
    expect(codes).toContain("news_mismatch");
    expect(codes).toContain("target_mismatch");
  });

  it("词形匹配支持常见屈折形式且拒绝子串误判", () => {
    expect(containsWordForm("She studies every day.", "study")).toBe(true);
    expect(containsWordForm("They are starting now.", "start")).toBe(true);
    expect(containsWordForm("The art is here.", "art")).toBe(true);
    expect(containsWordForm("The start is here.", "art")).toBe(false);
  });
});