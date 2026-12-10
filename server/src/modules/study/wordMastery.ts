import type { MasteryState, StudyVerdict } from "@wordfloat/contracts";

export interface MasterySnapshot {
  masteryState: MasteryState;
  correctStreak: number;
  masteredAt: string | null;
  lastGradedAt: string | null;
}

export interface MasteryTransition {
  update: MasterySnapshot;
  /** 本轮是否从 learning 变为 mastered */
  becameMastered: boolean;
}

/**
 * 单词掌握度状态机（唯一实现处）。
 *
 * 规则：
 * - correct：连续答对 +1；learning 连续 2 次 → mastered。
 * - partial / wrong：streak 清零；若已 mastered 则回退 learning。
 * - unverified（evidence 校验失败）：不改变 state/streak，只记录 lastGradedAt。
 */
export function applyWordMastery(
  current: MasterySnapshot,
  verdict: StudyVerdict,
  nowIso: string,
): MasteryTransition {
  if (verdict === "unverified") {
    return {
      update: { ...current, lastGradedAt: nowIso },
      becameMastered: false,
    };
  }

  if (verdict === "correct") {
    const nextStreak =
      current.masteryState === "mastered"
        ? Math.max(current.correctStreak, 2)
        : current.correctStreak + 1;
    const becameMastered = current.masteryState === "learning" && nextStreak >= 2;
    return {
      update: {
        masteryState: becameMastered || current.masteryState === "mastered" ? "mastered" : "learning",
        correctStreak: nextStreak,
        masteredAt: becameMastered ? nowIso : current.masteredAt,
        lastGradedAt: nowIso,
      },
      becameMastered,
    };
  }

  // partial / wrong
  return {
    update: {
      masteryState: "learning",
      correctStreak: 0,
      masteredAt: null,
      lastGradedAt: nowIso,
    },
    becameMastered: false,
  };
}