/** 单词归一化规则：同一用户下大小写、首尾空白不同视为同一个单词。 */
export function normalizeWord(raw: string): string {
  return raw.trim().toLowerCase();
}