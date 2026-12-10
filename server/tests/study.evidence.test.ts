import { describe, expect, it } from "vitest";
import { evidenceMatches, normalizeForEvidence } from "../src/modules/study/evidence";

describe("evidence 校验", () => {
  it("去空白后是译文子串才通过", () => {
    expect(evidenceMatches("这个 词表示  坚韧", "表示坚韧")).toBe(true);
    expect(evidenceMatches("这个 词表示  坚韧", "词表")).toBe(true);
  });

  it("非子串、空 evidence 都不通过", () => {
    expect(evidenceMatches("这个 词表示  坚韧", "模型编造的依据")).toBe(false);
    expect(evidenceMatches("这个 词表示  坚韧", "   ")).toBe(false);
    expect(evidenceMatches("", "证据")).toBe(false);
  });

  it("normalizeForEvidence 只移除空白", () => {
    expect(normalizeForEvidence(" a\n b\t c ")).toBe("abc");
  });
});