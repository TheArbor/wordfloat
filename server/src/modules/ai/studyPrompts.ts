import type { ChatMessage } from "./chatClient";
import type { StudyMaterialRequest } from "./studyMaterialProvider";

const MATERIAL_RULES = {
  sentenceCount: 5,
  passageCount: 2,
  passageWordMin: 100,
  passageWordMax: 140,
  passageTargetDensityMin: 0.03,
  passageTargetDensityMax: 0.06,
};

export function buildStudyMaterialMessages(request: StudyMaterialRequest): ChatMessage[] {
  const assignments = request.assignments.map((assignment) => ({
    position: assignment.position,
    kind: assignment.kind,
    targetWords: assignment.targetWords,
    news: {
      title: assignment.news.title,
      summary: assignment.news.summary,
      source: assignment.news.source,
      publishedAt: assignment.news.publishedAt,
      url: assignment.news.url,
    },
  }));

  return [
    {
      role: "system",
      content: [
        "你是一名面向中国学习者的英语学习材料编辑。你只输出一个严格 JSON 对象，不要输出 Markdown。",
        "输出结构：",
        '{"materials":[{"position":0,"kind":"sentence","text":"...","targetWords":["..."],"newsUrl":"..."}]}',
        "规则：",
        "1. 每个 assignment 对应一个 material，position/kind/targetWords/newsUrl 必须与输入一致；",
        "2. 每个目标词必须以原词或常见词形（复数、过去式、-ing 等）真实出现在正文中，不能被拆到其他单词里；",
        "3. sentence 材料写 1 个自然、简洁的英文句子，包含该材料的全部目标词；",
        "4. passage 材料必须 100-140 个英文单词，包含该材料的全部目标词，目标词数量占全文 3%-6%；",
        "5. 只能基于给定新闻摘要改写，不得编造与摘要冲突的事实，不得整句照抄摘要；",
        "6. 不要在正文里堆砌目标词清单，要写成自然的句子/短文；",
        "7. 正文使用英文；不要输出来源链接或日期（客户端会单独展示元信息）。",
      ].join("\n"),
    },
    {
      role: "user",
      content: JSON.stringify({ rules: MATERIAL_RULES, assignments }),
    },
  ];
}

export function buildTranslationGradingMessages(
  materials: Array<{
    position: number;
    text: string;
    targetWords: string[];
    translation: string;
  }>,
): ChatMessage[] {
  return [
    {
      role: "system",
      content: [
        "你是一名严谨的英语学习批改老师。你只输出一个严格 JSON 对象，不要输出 Markdown。",
        "输出结构：",
        '{"judgments":[{"position":0,"word":"...","verdict":"correct|partial|wrong","evidence":"...","correction":"..."}]}',
        "判定规则：",
        "1. 对每篇材料的每个目标词都必须给出一条 judgment，不能遗漏；",
        "2. verdict=correct 表示用户在译文中正确理解并译出了该词在该语境下的意思；partial 表示部分正确或含义不完整；wrong 表示错误或漏译；",
        "3. evidence 必须是用户译文中的一个原样片段（用于服务端校验），只写与该词判断相关的几个字；如果无法从译文中找到依据，evidence 留空字符串；",
        "4. correction 用简体中文给出正确译法或改进建议；",
        "5. 不要因为句子整体流畅就放过目标词的漏译，也不要只凭整体印象判定。",
      ].join("\n"),
    },
    {
      role: "user",
      content: JSON.stringify({ materials }),
    },
  ];
}