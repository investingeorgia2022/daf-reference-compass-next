export const RABBI_CACHE_NAME = 'daf-rabbi-media-v1';

export const RABBI_MEDIA_URLS: readonly string[] = [
  '/assets/rabbi/portrait.webp',
  '/assets/rabbi/listening.mp4',
  '/assets/rabbi/thinking.mp4',
  '/assets/rabbi/speaking.mp4',
  '/assets/rabbi/agreeing.mp4',
  '/assets/rabbi/challenging.mp4',
];

const DEFAULT_ESTIMATED_BYTES = 5 * 1024 * 1024; // 5 MB
const PDF_SAFETY_BUFFER_BYTES = 25 * 1024 * 1024; // Reserve >= 25 MB so offline PDFs are never starved

export interface RabbiCacheStatus {
  supported: boolean;
  cachedCount: number;
  totalCount: number;
  cachedUrls: string[];
  isComplete: boolean;
}

export interface RabbiDownloadProgress {
  completed: number;
  total: number;
  currentUrl: string;
  cachedCount: number;
}

export interface RabbiDownloadResult {
  ok: boolean;
  cachedCount: number;
  totalCount: number;
  failedUrls: string[];
  error?: string;
}

function isCacheApiAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    'caches' in window &&
    typeof window.caches?.open === 'function'
  );
}

/**
 * Checks whether the browser has enough storage headroom for rabbi media
 * while reserving at least 25 MB of safety buffer above `estimatedBytes`
 * so PDF offline storage is never starved.
 * Returns `true` if `navigator.storage.estimate()` is unavailable or `quota === 0`.
 */
export async function hasStorageHeadroom(
  estimatedBytes: number = DEFAULT_ESTIMATED_BYTES
): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.storage?.estimate !== 'function') {
    return true;
  }
  try {
    const estimate = await navigator.storage.estimate();
    const quota = estimate?.quota;
    const usage = estimate?.usage ?? 0;
    if (typeof quota !== 'number' || !Number.isFinite(quota) || quota <= 0) {
      return true;
    }
    const available = quota - usage;
    return available >= estimatedBytes + PDF_SAFETY_BUFFER_BYTES;
  } catch {
    return true;
  }
}

/**
 * Reports which of the 6 Rabbi media files are currently stored in `daf-rabbi-media-v1`.
 */
export async function getRabbiCacheStatus(): Promise<RabbiCacheStatus> {
  const totalCount = RABBI_MEDIA_URLS.length;
  if (!isCacheApiAvailable()) {
    return {
      supported: false,
      cachedCount: 0,
      totalCount,
      cachedUrls: [],
      isComplete: false,
    };
  }
  try {
    const cache = await window.caches.open(RABBI_CACHE_NAME);
    const cachedUrls: string[] = [];
    for (const url of RABBI_MEDIA_URLS) {
      const match = await cache.match(url);
      if (match) cachedUrls.push(url);
    }
    return {
      supported: true,
      cachedCount: cachedUrls.length,
      totalCount,
      cachedUrls,
      isComplete: cachedUrls.length === totalCount,
    };
  } catch {
    return {
      supported: false,
      cachedCount: 0,
      totalCount,
      cachedUrls: [],
      isComplete: false,
    };
  }
}

/**
 * Downloads all 6 Rabbi media assets into the isolated `daf-rabbi-media-v1` Cache API bucket.
 * Fetches with `{ cache: 'no-cache' }` (no Range header) and stores only HTTP 200 responses.
 */
export async function downloadRabbiAssetsOffline(
  onProgress?: (progress: RabbiDownloadProgress) => void
): Promise<RabbiDownloadResult> {
  const totalCount = RABBI_MEDIA_URLS.length;
  if (!isCacheApiAvailable()) {
    return {
      ok: false,
      cachedCount: 0,
      totalCount,
      failedUrls: [...RABBI_MEDIA_URLS],
      error: 'Offline media cache is not supported in this browser.',
    };
  }

  const enoughSpace = await hasStorageHeadroom();
  if (!enoughSpace) {
    const current = await getRabbiCacheStatus();
    return {
      ok: false,
      cachedCount: current.cachedCount,
      totalCount,
      failedUrls: [...RABBI_MEDIA_URLS],
      error:
        'Not enough free storage headroom. Keeping space reserved so your offline PDFs remain safe.',
    };
  }

  navigator.storage?.persist?.().catch(() => {});

  let cache: Cache;
  try {
    cache = await window.caches.open(RABBI_CACHE_NAME);
  } catch {
    return {
      ok: false,
      cachedCount: 0,
      totalCount,
      failedUrls: [...RABBI_MEDIA_URLS],
      error: 'Could not open the isolated rabbi media cache.',
    };
  }

  const failedUrls: string[] = [];
  let cachedCount = 0;

  for (let i = 0; i < totalCount; i += 1) {
    const url = RABBI_MEDIA_URLS[i]!;
    try {
      const response = await fetch(url, { cache: 'no-cache' });
      if (response.status === 200) {
        await cache.put(url, response.clone());
        cachedCount += 1;
      } else {
        failedUrls.push(url);
      }
    } catch {
      failedUrls.push(url);
    }

    onProgress?.({
      completed: i + 1,
      total: totalCount,
      currentUrl: url,
      cachedCount,
    });
  }

  const ok = failedUrls.length === 0;
  return {
    ok,
    cachedCount,
    totalCount,
    failedUrls,
    ...(ok
      ? {}
      : {
          error:
            cachedCount === 0
              ? 'Rabbi media assets are not hosted at /assets/rabbi/ yet (or network failed).'
              : `Cached ${cachedCount}/${totalCount}. ${failedUrls.length} file(s) could not be downloaded.`,
        }),
  };
}

/**
 * Deletes ONLY the isolated `daf-rabbi-media-v1` cache.
 * Never touches IndexedDB PDF databases, Perush Chavruta data, or any other cache.
 */
export async function clearRabbiCache(): Promise<boolean> {
  if (!isCacheApiAvailable()) return false;
  try {
    return await window.caches.delete(RABBI_CACHE_NAME);
  } catch {
    return false;
  }
}
