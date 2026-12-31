/**
 * Splits long answers into natural sentence-boundary chunks so TTS reads the full answer
 * without hitting server length limits or cutting off mid-sentence.
 */
export function splitIntoSpeechChunks(rawText: string, maxLen = 820): string[] {
  const normalized = rawText.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  // Split after sentence-ending punctuation (Georgian/English/Hebrew/Arabic) while keeping punctuation.
  const sentences = normalized
    .split(/(?<=[.!?։…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const pushOversized = (segment: string) => {
    let remaining = segment.trim();
    while (remaining.length > maxLen) {
      let cut = remaining.lastIndexOf(", ", maxLen);
      if (cut < maxLen * 0.45) cut = remaining.lastIndexOf("; ", maxLen);
      if (cut < maxLen * 0.45) cut = remaining.lastIndexOf(" ", maxLen);
      if (cut < maxLen * 0.25) cut = maxLen;
      chunks.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) {
      current = remaining;
    }
  };

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      pushOversized(sentence);
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxLen) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);

  return chunks.filter(Boolean);
}
