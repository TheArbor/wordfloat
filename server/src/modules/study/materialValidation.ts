import type { GeneratedStudyMaterial, StudyMaterialRequest } from "../ai/studyMaterialProvider";

export const STUDY_RULES = {
  sentenceCount: 5,
  passageCount: 2,
  sentenceTargetCount: 2,
  passageTargetCount: 5,
  totalTargetCount: 20,
  minLearningWords: 30,
  passageMinWords: 100,
  passageMaxWords: 140,
  passageDensityMin: 0.03,
  passageDensityMax: 0.06,
  masterWordStreak: 2,
} as const;

export interface ValidationIssue {
  position: number;
  code:
    | "material_count"
    | "material_kind"
    | "news_mismatch"
    | "target_mismatch"
    | "target_missing"
    | "passage_length"
    | "passage_density";
  message: string;
}

/**
 * 确定性校验 AI 生成的学习材料。
 * 不依赖模型自述，所有规则都在这里用文本和数量关系验证。
 */
export function validateStudyMaterialPlan(
  request: StudyMaterialRequest,
  materials: GeneratedStudyMaterial[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (materials.length !== request.assignments.length) {
    issues.push({
      position: -1,
      code: "material_count",
      message: `材料数量应为 ${request.assignments.length}，实际 ${materials.length}`,
    });
  }

  const sentenceCount = materials.filter((material) => material.kind === "sentence").length;
  const passageCount = materials.filter((material) => material.kind === "passage").length;
  if (sentenceCount !== STUDY_RULES.sentenceCount) {
    issues.push({
      position: -1,
      code: "material_kind",
      message: `句子材料应为 ${STUDY_RULES.sentenceCount} 篇，实际 ${sentenceCount} 篇`,
    });
  }
  if (passageCount !== STUDY_RULES.passageCount) {
    issues.push({
      position: -1,
      code: "material_kind",
      message: `短文材料应为 ${STUDY_RULES.passageCount} 篇，实际 ${passageCount} 篇`,
    });
  }

  const byPosition = new Map(materials.map((material) => [material.position, material]));

  for (const assignment of request.assignments) {
    const material = byPosition.get(assignment.position);
    if (!material) {
      issues.push({
        position: assignment.position,
        code: "material_count",
        message: "缺少该位置的材料",
      });
      continue;
    }

    if (material.kind !== assignment.kind) {
      issues.push({
        position: assignment.position,
        code: "material_kind",
        message: `材料类型应为 ${assignment.kind}，实际 ${material.kind}`,
      });
    }

    if (material.newsUrl !== assignment.news.url) {
      issues.push({
        position: assignment.position,
        code: "news_mismatch",
        message: "材料的来源链接与分配的新闻摘要不一致",
      });
    }

    const expected = new Set(assignment.targetWords.map((word) => word.toLowerCase()));
    const actual = new Set(material.targetWords.map((word) => word.toLowerCase()));
    if (expected.size !== actual.size || [...expected].some((word) => !actual.has(word))) {
      issues.push({
        position: assignment.position,
        code: "target_mismatch",
        message: "材料返回的目标词与分配的目标词不一致",
      });
    }

    for (const word of assignment.targetWords) {
      if (!containsWordForm(material.text, word)) {
        issues.push({
          position: assignment.position,
          code: "target_missing",
          message: `正文中找不到目标词或其词形：${word}`,
        });
      }
    }

    if (material.kind === "passage") {
      const wordCount = countEnglishWords(material.text);
      if (wordCount < STUDY_RULES.passageMinWords || wordCount > STUDY_RULES.passageMaxWords) {
        issues.push({
          position: assignment.position,
          code: "passage_length",
          message: `短文长度应为 ${STUDY_RULES.passageMinWords}-${STUDY_RULES.passageMaxWords} 词，实际 ${wordCount} 词`,
        });
      }
      const density = wordCount > 0 ? assignment.targetWords.length / wordCount : 0;
      if (
        density < STUDY_RULES.passageDensityMin ||
        density > STUDY_RULES.passageDensityMax
      ) {
        issues.push({
          position: assignment.position,
          code: "passage_density",
          message: `短文生词密度应为 3%-6%，实际 ${(density * 100).toFixed(2)}%`,
        });
      }
    }
  }

  return issues;
}

/** 统计英文词数（连字符/撇号算一个词）。 */
export function countEnglishWords(text: string): number {
  return text.match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g)?.length ?? 0;
}

/** 目标词以原词或常见词形出现在正文中（大小写不敏感、整词边界）。 */
export function containsWordForm(text: string, targetWord: string): boolean {
  const lowerText = text.toLowerCase();
  return wordForms(targetWord).some((form) => {
    const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(lowerText);
  });
}

function wordForms(word: string): string[] {
  const base = word.toLowerCase();
  const forms = new Set<string>([
    base,
    `${base}s`,
    `${base}es`,
    `${base}ed`,
    `${base}d`,
    `${base}ing`,
  ]);

  if (base.endsWith("e")) {
    forms.add(`${base.slice(0, -1)}ing`);
  }
  if (base.endsWith("y")) {
    forms.add(`${base.slice(0, -1)}ies`);
    forms.add(`${base.slice(0, -1)}ied`);
  }
  if (/[^aeiou][aeiou][^aeiouwy]$/.test(base)) {
    forms.add(`${base}${base.slice(-1)}ing`);
    forms.add(`${base}${base.slice(-1)}ed`);
  }
  return [...forms];
}