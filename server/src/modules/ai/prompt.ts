/** 发送给 OpenAI 兼容模型的提示词。输出格式必须与 wordDefinitionSchema 对齐。 */
export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export function buildDefinitionMessages(word: string): ChatMessage[] {
  return [
    {
      role: "system",
      content: [
        "你是一名严谨的英汉词典编辑。用户会给出一个英文单词，你只输出一个 JSON 对象，不要输出 Markdown 代码块或任何解释。",
        "JSON 结构必须严格如下：",
        '{ "word": "单词原型", "phonetic": "/音标/", "meanings": [{ "partOfSpeech": "n.", "translation": "中文释义" }], "examples": [{ "en": "英文例句", "zh": "例句中文翻译" }], "mnemonic": "一句简短的中文记忆提示" }',
        "要求：",
        "1. meanings 给出 2-4 个常见义项，词性用 n. / v. / adj. / adv. / prep. 等缩写；",
        "2. examples 给出 1-2 个自然、简短的例句；",
        "3. 所有解释使用简体中文，音标使用国际音标并用斜杠包裹；",
        "4. 如果单词有多种拼写或屈折形式，word 字段返回用户输入的原形。",
      ].join("\n"),
    },
    { role: "user", content: word },
  ];
}