export const CHAVRUTA_SPLIT_STORAGE_KEY = 'chavruta-split-ratio-v1';
export const CHAVRUTA_SPLIT_DEFAULT_RATIO = 0.56;
export const CHAVRUTA_SPLIT_WIDE_RATIO = 0.44;
export const CHAVRUTA_MIN_GEMARA_PX = 300;
export const CHAVRUTA_MIN_RABBI_PX = 280;
export const CHAVRUTA_SPLIT_DIVIDER_PX = 12;

export function clampChavrutaSplitRatio(ratio: number, containerWidthPx: number): number {
  const safeRatio = Number.isFinite(ratio) ? ratio : CHAVRUTA_SPLIT_DEFAULT_RATIO;
  const usableWidth = containerWidthPx - CHAVRUTA_SPLIT_DIVIDER_PX;

  if (!Number.isFinite(usableWidth) || usableWidth <= 0) {
    return Math.min(0.68, Math.max(0.32, safeRatio));
  }

  const minSum = CHAVRUTA_MIN_GEMARA_PX + CHAVRUTA_MIN_RABBI_PX;
  if (usableWidth <= minSum) {
    return CHAVRUTA_MIN_GEMARA_PX / minSum;
  }

  const minRatio = CHAVRUTA_MIN_GEMARA_PX / usableWidth;
  const maxRatio = 1 - CHAVRUTA_MIN_RABBI_PX / usableWidth;
  return Math.min(maxRatio, Math.max(minRatio, safeRatio));
}

export function loadChavrutaSplitRatio(): number {
  if (typeof window === 'undefined') return CHAVRUTA_SPLIT_DEFAULT_RATIO;
  try {
    const raw = window.localStorage.getItem(CHAVRUTA_SPLIT_STORAGE_KEY);
    if (!raw) return CHAVRUTA_SPLIT_DEFAULT_RATIO;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= 1) {
      return CHAVRUTA_SPLIT_DEFAULT_RATIO;
    }
    return parsed;
  } catch {
    return CHAVRUTA_SPLIT_DEFAULT_RATIO;
  }
}

export function saveChavrutaSplitRatio(ratio: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHAVRUTA_SPLIT_STORAGE_KEY, ratio.toFixed(4));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
