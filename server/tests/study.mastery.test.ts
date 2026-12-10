import { describe, expect, it } from "vitest";
import { applyWordMastery, type MasterySnapshot } from "../src/modules/study/wordMastery";

const base: MasterySnapshot = {
  masteryState: "learning",
  correctStreak: 0,
  masteredAt: null,
  lastGradedAt: null,
};
const now = "2026-12-10T00:00:00.000Z";

describe("单词掌握度状态机", () => {
  it("连续两次 correct 才 mastered", () => {
    const first = applyWordMastery(base, "correct", now);
    expect(first.update.masteryState).toBe("learning");
    expect(first.update.correctStreak).toBe(1);
    expect(first.becameMastered).toBe(false);

    const second = applyWordMastery(first.update, "correct", now);
    expect(second.update.masteryState).toBe("mastered");
    expect(second.update.correctStreak).toBe(2);
    expect(second.update.masteredAt).toBe(now);
    expect(second.becameMastered).toBe(true);
  });

  it("半对或错会把连续正确清零", () => {
    const oneCorrect = applyWordMastery(base, "correct", now).update;
    const partial = applyWordMastery(oneCorrect, "partial", now);
    expect(partial.update.correctStreak).toBe(0);
    expect(partial.update.masteryState).toBe("learning");
  });

  it("已掌握词抽检错误会回退 learning", () => {
    const mastered: MasterySnapshot = {
      masteryState: "mastered",
      correctStreak: 2,
      masteredAt: now,
      lastGradedAt: now,
    };
    const wrong = applyWordMastery(mastered, "wrong", now);
    expect(wrong.update.masteryState).toBe("learning");
    expect(wrong.update.correctStreak).toBe(0);
    expect(wrong.update.masteredAt).toBeNull();
  });

  it("unverified 不计入 streak、不改变状态", () => {
    const oneCorrect = applyWordMastery(base, "correct", now).update;
    const unverified = applyWordMastery(oneCorrect, "unverified", now);
    expect(unverified.update.correctStreak).toBe(1);
    expect(unverified.update.masteryState).toBe("learning");
  });
});