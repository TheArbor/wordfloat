import type { StudyVerdict } from "@wordfloat/contracts";

/** 批改时一篇材料及其用户译文。 */
export interface GradingMaterial {
  position: number;
  text: string;
  targetWords: string[];
  translation: string;
}

export interface GradingRequest {
  materials: GradingMaterial[];
}

/** 模型未校验的原始判定；evidence 是否可信由服务端验证。 */
export interface RawWordJudgment {
  position: number;
  word: string;
  verdict: Exclude<StudyVerdict, "unverified">;
  evidence: string;
  correction: string;
}

/**
 * 译文批改契约。实现不得直接修改掌握状态：
 * 判定只返回 verdict/evidence/correction，状态机在 wordMastery 中执行。
 */
export interface TranslationGrader {
  readonly name: string;
  grade(userId: number, request: GradingRequest): Promise<RawWordJudgment[]>;
}

export class TranslationGraderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TranslationGraderError";
  }
}