import type {
  GradingRequest,
  RawWordJudgment,
  TranslationGrader,
} from "./translationGrader";

/**
 * 确定性 mock 批改器：
 * - 译文含 [wrong] 或 [wrong:word] → wrong
 * - 含 [partial] → partial
 * - 含 [unverified] → 返回一条不在译文中的 evidence，供服务端验证 unverified
 * - 其余 → correct，evidence 使用译文本身
 */
export class MockTranslationGrader implements TranslationGrader {
  readonly name = "mock-translation-grader";

  async grade(_userId: number, request: GradingRequest): Promise<RawWordJudgment[]> {
    const judgments: RawWordJudgment[] = [];
    for (const material of request.materials) {
      const lowerTranslation = material.translation.toLowerCase();
      for (const word of material.targetWords) {
        const lowerWord = word.toLowerCase();
        let verdict: RawWordJudgment["verdict"] = "correct";
        if (
          lowerTranslation.includes(`[wrong:${lowerWord}]`) ||
          lowerTranslation.includes("[wrong]")
        ) {
          verdict = "wrong";
        } else if (
          lowerTranslation.includes(`[partial:${lowerWord}]`) ||
          lowerTranslation.includes("[partial]")
        ) {
          verdict = "partial";
        }

        const forceUnverified = lowerTranslation.includes("[unverified]");
        judgments.push({
          position: material.position,
          word,
          verdict,
          evidence: forceUnverified
            ? "这段证据并不在用户译文中"
            : material.translation.trim(),
          correction: `Mock 正确译法：${word} 在当前语境中的中文含义`,
        });
      }
    }
    return judgments;
  }
}