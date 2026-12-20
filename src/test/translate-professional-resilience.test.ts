import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConcurrencyLimiter,
  InFlightDeduper,
  QueueSaturatedError,
  TtlLruCache,
  buildTranslateCacheKey,
  computeBackoffMs,
  withRetryAndFallback,
} from "../server/translateResilience";
import {
  fetchTranslateProfessional,
  resetTranslateClientStateForTests,
} from "../talmud/utils/georgianTranslator";

describe("translateResilience (server)", () => {
  it("normalizes whitespace in cache keys and differentiates target language/rules/model", () => {
    const k1 = buildTranslateCacheKey({
      provider: "ai",
      hebrewOriginal: "מאימתי   קורין\nאת שמע",
      englishHint: "From when do we recite",
      sourceLang: "auto",
      targetLang: "ka",
      sectionType: "gemara",
      modelScope: "server:m1>m2",
    });
    const k2 = buildTranslateCacheKey({
      provider: "ai",
      hebrewOriginal: "  מאימתי קורין את שמע ",
      englishHint: "From when   do we recite",
      sourceLang: "auto",
      targetLang: "KA",
      sectionType: "Gemara",
      modelScope: "server:m1>m2",
    });
    const kDifferentLang = buildTranslateCacheKey({
      provider: "ai",
      hebrewOriginal: "מאימתי קורין את שמע",
      englishHint: "From when do we recite",
      sourceLang: "auto",
      targetLang: "he",
      sectionType: "gemara",
      modelScope: "server:m1>m2",
    });
    const kDifferentRules = buildTranslateCacheKey({
      provider: "ai",
      hebrewOriginal: "מאימתי קורין את שמע",
      englishHint: "From when do we recite",
      sourceLang: "auto",
      targetLang: "ka",
      sectionType: "gemara",
      modelScope: "server:m1>m2",
      rulesVersion: "georgian-translit-v2",
    });

    expect(k1).toBe(k2);
    expect(k1).not.toBe(kDifferentLang);
    expect(k1).not.toBe(kDifferentRules);
  });

  it("evicts least-recently-used entries and expires entries past TTL", () => {
    let clock = 1000;
    const cache = new TtlLruCache<string>({ maxEntries: 2, ttlMs: 5000, now: () => clock });
    cache.set("a", "1");
    cache.set("b", "2");
    expect(cache.get("a")).toBe("1"); // refreshes "a"
    cache.set("c", "3"); // should evict "b"
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe("1");
    expect(cache.get("c")).toBe("3");

    clock = 7000; // past TTL (1000 + 5000)
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("c")).toBeUndefined();
  });

  it("enforces bounded concurrency and rejects with QueueSaturatedError when full", async () => {
    const limiter = new ConcurrencyLimiter({ maxConcurrent: 2, maxQueue: 1, waitTimeoutMs: 500 });
    let running = 0;
    let maxObserved = 0;
    const resolvers: Array<() => void> = [];

    const makeTask = () =>
      limiter.run(
        () =>
          new Promise<void>((resolve) => {
            running += 1;
            maxObserved = Math.max(maxObserved, running);
            resolvers.push(() => {
              running -= 1;
              resolve();
            });
          }),
      );

    const p1 = makeTask();
    const p2 = makeTask();
    const p3 = makeTask(); // queued (1/1)
    await expect(makeTask()).rejects.toBeInstanceOf(QueueSaturatedError);

    expect(maxObserved).toBe(2);
    resolvers.shift()?.();
    await p1;
    // Let queued p3 start
    await Promise.resolve();
    expect(maxObserved).toBe(2);

    while (resolvers.length > 0) {
      resolvers.shift()?.();
      await Promise.resolve();
    }
    await Promise.all([p2, p3]);
    expect(limiter.inFlightCount).toBe(0);
    expect(limiter.queuedCount).toBe(0);
  });

  it("coalesces concurrent identical server requests with InFlightDeduper", async () => {
    const deduper = new InFlightDeduper<string>();
    let calls = 0;
    let resolveFn: (v: string) => void = () => {};
    const factory = () => {
      calls += 1;
      return new Promise<string>((r) => {
        resolveFn = r;
      });
    };

    const r1 = deduper.run("same-key", factory);
    const r2 = deduper.run("same-key", factory);
    expect(r1.deduped).toBe(false);
    expect(r2.deduped).toBe(true);
    expect(calls).toBe(1);

    resolveFn("translated");
    expect(await Promise.all([r1.promise, r2.promise])).toEqual(["translated", "translated"]);
    expect(deduper.size).toBe(0);
  });

  it("retries transient 503 with exponential backoff + jitter and falls back to lighter same-project model", async () => {
    const sleeps: number[] = [];
    const seenModels: string[] = [];

    const out = await withRetryAndFallback<string>({
      models: ["gemini-4-hydrogen", "gemini-3.1-flash-lite"],
      maxRetriesPerModel: 1,
      maxTotalAttempts: 3,
      baseBackoffMs: 200,
      maxBackoffMs: 1000,
      random: () => 0.5,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      attemptFn: async (model) => {
        seenModels.push(model);
        if (model === "gemini-4-hydrogen") {
          const err = new Error("Service unavailable 503") as Error & { status: number };
          err.status = 503;
          throw err;
        }
        return "ქართული თარგმანი";
      },
    });

    expect(out).toBe("ქართული თარგმანი");
    expect(seenModels).toEqual(["gemini-4-hydrogen", "gemini-4-hydrogen", "gemini-3.1-flash-lite"]);
    expect(sleeps.length).toBe(1);
    expect(sleeps[0]).toBeGreaterThanOrEqual(200);
    expect(computeBackoffMs(1, { baseMs: 200, maxMs: 1000, random: () => 0 })).toBe(400);
  });

  it("does not retry non-transient 401 errors", async () => {
    let attempts = 0;
    await expect(
      withRetryAndFallback<string>({
        models: ["gemini-4-hydrogen", "gemini-3.1-flash-lite"],
        maxRetriesPerModel: 2,
        maxTotalAttempts: 3,
        sleep: async () => {},
        attemptFn: async () => {
          attempts += 1;
          const err = new Error("Unauthorized") as Error & { status: number };
          err.status = 401;
          throw err;
        },
      }),
    ).rejects.toThrow("Unauthorized");
    expect(attempts).toBe(1);
  });
});

describe("fetchTranslateProfessional (client)", () => {
  beforeEach(() => {
    resetTranslateClientStateForTests();
    window.localStorage.clear();
  });

  it("deduplicates concurrent identical requests into one network call", async () => {
    let resolveFetch: (r: Response) => void = () => {};
    const fetchSpy = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((r) => {
          resolveFetch = r;
        }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    try {
      const payload = { hebrewOriginal: "מאימתי   קורין", targetLang: "ka", sectionType: "gemara" };
      const p1 = fetchTranslateProfessional(payload);
      const p2 = fetchTranslateProfessional({
        hebrewOriginal: "מאימתי קורין",
        targetLang: "ka",
        sectionType: "gemara",
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      resolveFetch(
        new Response(JSON.stringify({ translation: "როდიდან კითხულობენ" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.translation).toBe("როდიდან კითხულობენ");
      expect(r2.translation).toBe("როდიდან კითხულობენ");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("pauses subsequent burst requests after 503/429 and respects Retry-After", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "gemini_busy", translation: "" }), {
        status: 503,
        headers: { "content-type": "application/json", "Retry-After": "120" },
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    try {
      const first = await fetchTranslateProfessional({
        hebrewOriginal: "תנא היכא קאי",
        targetLang: "ka",
      });
      expect(first.ok).toBe(false);
      expect(first.status).toBe(503);
      expect(first.retryAfterMs).toBe(120_000);

      const second = await fetchTranslateProfessional({
        hebrewOriginal: "משעה שהכהנים",
        targetLang: "ka",
      });
      expect(second.skipped).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reuses cached responses across sequential identical calls without hitting the network", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ translation: "შემაყის კითხვა" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    try {
      const first = await fetchTranslateProfessional({
        hebrewOriginal: "קריאת שמע",
        targetLang: "ka",
      });
      const second = await fetchTranslateProfessional({
        hebrewOriginal: "  קריאת   שמע ",
        targetLang: "ka",
      });
      expect(first).toEqual({ ok: true, status: 200, translation: "შემაყის კითხვა" });
      expect(second).toEqual({ ok: true, status: 200, translation: "შემაყის კითხვა" });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("enforces bounded concurrency (max 3 simultaneous POSTs) for distinct bursts", async () => {
    let active = 0;
    let maxActive = 0;
    const resolvers: Array<() => void> = [];
    const fetchSpy = vi.fn().mockImplementation(() => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      return new Promise<Response>((resolve) => {
        resolvers.push(() => {
          active -= 1;
          resolve(
            new Response(JSON.stringify({ translation: "თარგმანი" }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
        });
      });
    });
    vi.stubGlobal("fetch", fetchSpy);
    try {
      const promises = ["א", "ב", "ג", "ד", "ה"].map((word) =>
        fetchTranslateProfessional({ hebrewOriginal: word, targetLang: "ka" }),
      );
      let allSettled = false;
      const allPromise = Promise.all(promises).finally(() => {
        allSettled = true;
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(maxActive).toBe(3);

      while (!allSettled) {
        const next = resolvers.shift();
        if (next) {
          next();
        }
        await new Promise((r) => setTimeout(r, 0));
      }
      await allPromise;
      expect(fetchSpy).toHaveBeenCalledTimes(5);
      expect(maxActive).toBe(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
