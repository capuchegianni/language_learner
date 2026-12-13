export function buildEx3Section(
  nativeLanguage: string,
  targetLanguage: string,
): string {
  return `  "exercise3": {
    "instruction": "Translate this text (30-50 words story) from ${nativeLanguage} to ${targetLanguage} (do NOT give answers)",
    "textToTranslate": "Story text in natural ${nativeLanguage} using target vocabulary and grammar..."
  }`;
}
