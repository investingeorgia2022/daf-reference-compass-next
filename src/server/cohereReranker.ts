import { readServerEnv, type AiRouterEnvLike } from "./aiFallbackRouter";

export interface CohereRerankResult {
  ok: boolean;
  skipped?: boolean;
  results: Array<{
    index: number;
    relevanceScore: number;
    document: string;
  }>;
  error?: string;
}

export interface CohereRerankOptions {
  query: string;
  documents: string[];
  topN?: number;
  model?: string;
  timeoutMs?: number;
  env?: AiRouterEnvLike;
  fetchFn?: typeof fetch;
}

/**
 * Optional Cohere source-reranking helper for Halakha/Torah RAG pipelines.
 * Reads COHERE_API_KEY exclusively from server-side environment variables and
 * degrades cleanly when unconfigured or unavailable.
 */
export async function rerankSourcesWithCohere(
  opts: CohereRerankOptions,
): Promise<CohereRerankResult> {
  const apiKey = readServerEnv("COHERE_API_KEY", opts.env);
  const docs = opts.documents
    .map((d) => d.trim())
    .filter(Boolean)
    .slice(0, 100);
  if (!apiKey || !opts.query.trim() || docs.length === 0) {
    return {
      ok: true,
      skipped: true,
      results: docs.map((document, index) => ({
        index,
        relevanceScore: 1 / (index + 1),
        document,
      })),
    };
  }

  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = Math.min(15_000, Math.max(2_000, Math.round(opts.timeoutMs ?? 8_000)));
  const topN = Math.min(docs.length, Math.max(1, Math.round(opts.topN ?? docs.length)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn("https://api.cohere.com/v2/rerank", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: opts.model?.trim() || "rerank-v3.5",
        query: opts.query.trim().slice(0, 2000),
        documents: docs,
        top_n: topN,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      console.warn(`[cohere-reranker] Rerank failed (${res.status}) — returning original order.`);
      return {
        ok: false,
        error: `http_${res.status}`,
        results: docs.map((document, index) => ({
          index,
          relevanceScore: 1 / (index + 1),
          document,
        })),
      };
    }

    const data = (await res.json()) as {
      results?: Array<{ index?: number; relevance_score?: number }>;
    };
    const ranked = Array.isArray(data.results)
      ? data.results
          .filter(
            (r): r is { index: number; relevance_score: number } =>
              typeof r?.index === "number" &&
              r.index >= 0 &&
              r.index < docs.length &&
              typeof r?.relevance_score === "number",
          )
          .map((r) => ({
            index: r.index,
            relevanceScore: r.relevance_score,
            document: docs[r.index]!,
          }))
      : [];

    if (ranked.length === 0) {
      return {
        ok: false,
        error: "empty_rerank",
        results: docs.map((document, index) => ({
          index,
          relevanceScore: 1 / (index + 1),
          document,
        })),
      };
    }

    return { ok: true, results: ranked };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    console.warn(
      `[cohere-reranker] Rerank failed (${isTimeout ? "timeout" : "network_error"}) — returning original order.`,
    );
    return {
      ok: false,
      error: isTimeout ? "timeout" : "network_error",
      results: docs.map((document, index) => ({
        index,
        relevanceScore: 1 / (index + 1),
        document,
      })),
    };
  } finally {
    clearTimeout(timer);
  }
}
