export class ModelJsonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModelJsonError";
  }
}

/** 从模型输出中提取 JSON 对象，容忍 ```json 代码块与前后说明文字。 */
export function parseJsonObject(content: string): unknown {
  const cleaned = content
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new ModelJsonError("AI 未返回 JSON 对象");
  }
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new ModelJsonError("AI 返回的 JSON 无法解析");
  }
}