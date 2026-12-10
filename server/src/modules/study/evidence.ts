/** evidence 校验：去空白后必须严格是用户译文的子串。 */
export function normalizeForEvidence(text: string): string {
  return text.replace(/\s+/g, "");
}

export function evidenceMatches(translation: string, evidence: string): boolean {
  const normalizedEvidence = normalizeForEvidence(evidence);
  if (!normalizedEvidence) return false;
  return normalizeForEvidence(translation).includes(normalizedEvidence);
}