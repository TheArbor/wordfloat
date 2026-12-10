import type { ReactNode } from "react";

/** 高亮材料中的目标词（支持常见词形，大小写不敏感）。 */
export function highlightTargetWords(text: string, targets: string[]): ReactNode {
  const forms = [...new Set(targets.flatMap(wordForms))].sort(
    (left, right) => right.length - left.length,
  );
  if (forms.length === 0) return text;

  const pattern = new RegExp(
    `(?<![A-Za-z0-9])(${forms.map(escapeRegExp).join("|")})(?![A-Za-z0-9])`,
    "gi",
  );
  const formSet = new Set(forms.map((form) => form.toLowerCase()));
  return text.split(pattern).map((part, index) =>
    formSet.has(part.toLowerCase()) ? (
      <mark className="target-highlight" key={`${part}-${index}`}>
        {part}
      </mark>
    ) : (
      part
    ),
  );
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
  if (base.endsWith("e")) forms.add(`${base.slice(0, -1)}ing`);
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}