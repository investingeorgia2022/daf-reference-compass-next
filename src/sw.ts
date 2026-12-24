/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare global {
  interface Window {
    __WB_MANIFEST: Array<{ url: string; revision: string | null } | string>;
  }
}

const sw = self as unknown as ServiceWorkerGlobalScope;

// Isolated Rabbi media cache (never shares buckets with PDFs or app shell)
const RABBI_CACHE_NAME = 'daf-rabbi-media-v1';
const RABBI_CACHE_PREFIX = 'daf-rabbi-media-';
const RABBI_PATH_PREFIX = '/assets/rabbi/';

// Migrated runtime caches from the original public/sw.js
const SEFARIA_CACHE = 'talmud-sefaria-texts-cache';
const TRANSLATIONS_CACHE = 'talmud-translations-cache';
const FONTS_CACHE = 'google-fonts-cache';
const APP_SHELL_CACHE = 'talmud-app-shell-v3';

// Keep autoUpdate / SKIP_WAITING behavior intact
sw.skipWaiting();
clientsClaim();

sw.addEventListener('message', (event: ExtendableMessageEvent) => {
  const data = event.data as { type?: string } | null;
  if (data && data.type === 'SKIP_WAITING') {
    void sw.skipWaiting();
  }
});

// Precache app bundle assets (injected by vite-plugin-pwa with /assets/rabbi/** excluded)
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

sw.addEventListener('install', (event: ExtendableEvent) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then((cache) => cache.addAll(['/', '/icon.svg']).catch(() => undefined))
  );
});

sw.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith(RABBI_CACHE_PREFIX) && key !== RABBI_CACHE_NAME) ||
              (key.startsWith('talmud-app-shell-') && key !== APP_SHELL_CACHE)
          )
          .map((key) => caches.delete(key))
      )
    )
  );
});

async function cacheFirst(request: Request, cacheName: string): Promise<Response> {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && (response.status === 200 || response.status === 0)) {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

/**
 * Parses an HTTP `Range: bytes=...` header against a known total byte length.
 * Supports `bytes=start-end`, `bytes=start-`, Safari `bytes=0-1`, and suffix `bytes=-length`.
 * Returns `null` when the range is invalid or unsatisfiable (caller responds with 416).
 */
function parseByteRange(rangeHeader: string, total: number): { start: number; end: number } | null {
  if (total <= 0) return null;
  const trimmed = rangeHeader.trim();
  if (!/^bytes=/i.test(trimmed)) return null;

  const spec = trimmed.slice(6).split(',')[0]?.trim();
  if (!spec) return null;

  const dashIdx = spec.indexOf('-');
  if (dashIdx === -1) return null;

  const rawStart = spec.slice(0, dashIdx).trim();
  const rawEnd = spec.slice(dashIdx + 1).trim();

  if (rawStart === '' && rawEnd === '') return null;

  if (rawStart === '') {
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    const start = Math.max(0, total - suffixLength);
    return { start, end: total - 1 };
  }

  const start = Number.parseInt(rawStart, 10);
  if (!Number.isFinite(start) || start < 0 || start >= total) return null;

  if (rawEnd === '') {
    return { start, end: total - 1 };
  }

  const parsedEnd = Number.parseInt(rawEnd, 10);
  if (!Number.isFinite(parsedEnd) || parsedEnd < start) return null;

  return { start, end: Math.min(parsedEnd, total - 1) };
}

async function handleRabbiMediaRequest(request: Request, url: URL): Promise<Response> {
  const cache = await caches.open(RABBI_CACHE_NAME);
  const cached = (await cache.match(url.pathname)) || (await cache.match(request));
  if (!cached) {
    return fetch(request);
  }

  const rangeHeader = request.headers.get('range');
  const isMp4 = url.pathname.toLowerCase().endsWith('.mp4');
  if (rangeHeader && isMp4) {
    const buffer = await cached.arrayBuffer();
    const total = buffer.byteLength;
    const parsed = parseByteRange(rangeHeader, total);
    if (!parsed) {
      return new Response(null, {
        status: 416,
        statusText: 'Range Not Satisfiable',
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes */${total}`,
        },
      });
    }
    const { start, end } = parsed;
    const chunk = buffer.slice(start, end + 1);
    return new Response(chunk, {
      status: 206,
      statusText: 'Partial Content',
      headers: {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(chunk.byteLength),
      },
    });
  }

  return cached;
}

// Intercept GET /assets/rabbi/* before Workbox routes so 206 Range responses always work.
sw.addEventListener('fetch', (event: FetchEvent) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Skip Vite internal dev requests
  if (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/src/')
  ) {
    return;
  }

  // Isolated Rabbi media cache with HTTP 206 byte-range support for .mp4
  if (url.origin === sw.location.origin && url.pathname.startsWith(RABBI_PATH_PREFIX)) {
    event.respondWith(handleRabbiMediaRequest(req, url));
    return;
  }

  // Local API calls must never be cached in shared SW caches
  if (url.origin === sw.location.origin && url.pathname.startsWith('/api/')) {
    return;
  }

  // 1. Sefaria Talmud Texts & Commentaries API — CacheFirst
  if (
    (url.hostname === 'sefaria.org' || url.hostname.endsWith('.sefaria.org')) &&
    url.pathname.startsWith('/api/')
  ) {
    event.respondWith(cacheFirst(req, SEFARIA_CACHE));
    return;
  }

  // 2. Live Translations — CacheFirst
  if (url.hostname.includes('translate.googleapis.com')) {
    event.respondWith(cacheFirst(req, TRANSLATIONS_CACHE));
    return;
  }

  // 3. Google Fonts — CacheFirst
  if (
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')
  ) {
    event.respondWith(cacheFirst(req, FONTS_CACHE));
    return;
  }
});

// SPA NavigationRoute (NetworkFirst with App Shell fallback), excluding /assets/rabbi/ and /api/
registerRoute(
  new NavigationRoute(
    async ({ request }) => {
      try {
        const res = await fetch(request);
        if (res.ok) {
          caches
            .open(APP_SHELL_CACHE)
            .then((c) => c.put('/', res.clone()))
            .catch(() => undefined);
        }
        return res;
      } catch {
        const cache = await caches.open(APP_SHELL_CACHE);
        return (
          (await cache.match('/')) ||
          new Response('ოფლაინ გვერდი ჯერ არ არის შენახული', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      }
    },
    {
      denylist: [/^\/api\//, /^\/assets\/rabbi\//, /^\/__/],
    }
  )
);
