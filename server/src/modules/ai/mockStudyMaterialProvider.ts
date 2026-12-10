import type {
  GeneratedStudyMaterial,
  StudyMaterialProvider,
  StudyMaterialRequest,
} from "./studyMaterialProvider";

export interface MockStudyMaterialProviderOptions {
  /** 前 N 次返回不合格材料，用于验证“重试一次” */
  invalidAttempts?: number;
  /** 永远返回不合格材料，用于验证最终报错 */
  alwaysInvalid?: boolean;
}

/**
 * 确定性 mock 材料生成器：不联网、不调用 AI，
 * 输出满足长度/密度/目标词包含关系的材料，供测试与本地演示使用。
 */
export class MockStudyMaterialProvider implements StudyMaterialProvider {
  readonly name = "mock-study-material";
  calls = 0;

  constructor(private readonly options: MockStudyMaterialProviderOptions = {}) {}

  async generate(_userId: number, request: StudyMaterialRequest): Promise<GeneratedStudyMaterial[]> {
    this.calls += 1;
    const invalid =
      this.options.alwaysInvalid === true ||
      (this.options.invalidAttempts ?? 0) >= this.calls;

    const materials = request.assignments.map((assignment) => {
      const text =
        assignment.kind === "passage"
          ? buildPassage(assignment.targetWords)
          : buildSentence(assignment.targetWords);
      return {
        position: assignment.position,
        kind: assignment.kind,
        text,
        targetWords: [...assignment.targetWords],
        newsUrl: assignment.news.url,
      };
    });

    if (invalid && materials.length > 0) {
      // 短文故意写短：触发长度/密度校验失败
      materials[0] = {
        ...materials[0]!,
        text: "Too short.",
      };
    }
    return materials;
  }
}

function buildSentence(words: string[]): string {
  return `The report explains why ${words[0]} and ${words[1]} matter in everyday life.`;
}

function buildPassage(words: string[]): string {
  const intro =
    `This short report looks at ${words.join(", ")}. ` +
    "It describes how people use these ideas in daily work and why the details matter. ";
  const filler =
    "Readers can compare the examples with their own experience and notice small changes over time. ";
  let text = intro;
  while (countEnglishWords(text) < 110) {
    text += filler;
  }
  return text.trim();
}

function countEnglishWords(text: string): number {
  return text.match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g)?.length ?? 0;
}