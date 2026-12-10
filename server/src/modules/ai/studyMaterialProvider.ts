import type { StudyMaterialKind } from "@wordfloat/contracts";
import type { NewsCandidate } from "../news/newsSource";

export interface StudyMaterialAssignment {
  position: number;
  kind: StudyMaterialKind;
  targetWords: string[];
  news: NewsCandidate;
}

export interface StudyMaterialRequest {
  assignments: StudyMaterialAssignment[];
}

export interface GeneratedStudyMaterial {
  position: number;
  kind: StudyMaterialKind;
  text: string;
  targetWords: string[];
  newsUrl: string;
}

/**
 * 学习材料生成契约。产出的材料是否合格由 StudyMaterialValidator 做确定性校验，
 * provider 只负责生成。
 */
export interface StudyMaterialProvider {
  readonly name: string;
  generate(userId: number, request: StudyMaterialRequest): Promise<GeneratedStudyMaterial[]>;
}

export class StudyMaterialProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StudyMaterialProviderError";
  }
}