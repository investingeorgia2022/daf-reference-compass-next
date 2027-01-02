import React, { useCallback, useEffect, useState } from "react";
import { Activity, Loader2, Play, RefreshCw } from "lucide-react";

interface ProviderHealthRow {
  providerId: string;
  providerName: string;
  role: "primary" | "fallback" | "reranker";
  priority: number;
  model: string;
  configured: boolean;
  requiredEnvVars: string[];
  reachable?: boolean;
  httpStatus?: number;
  latencyMs?: number;
  note?: string;
}

interface HealthResponse {
  ok: boolean;
  checkedAt: string;
  configuredCount: number;
  totalChatProviders: number;
  cohereConfigured: boolean;
  providers: ProviderHealthRow[];
}

interface RouterTestResponse {
  ok: boolean;
  answer?: string;
  providerName?: string;
  modelUsed?: string;
  fallbackCount?: number;
  latencyMs?: number;
  error?: string;
  message?: string;
}

export const AiRouterHealthSection: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [healthError, setHealthError] = useState("");

  const [testQuestion, setTestQuestion] = useState(
    "What is the blessing recited over bread, and what is its source?",
  );
  const [testingRouter, setTestingRouter] = useState(false);
  const [testResult, setTestResult] = useState<RouterTestResponse | null>(null);

  const loadHealth = useCallback(async (probe: boolean) => {
    setLoadingHealth(true);
    setHealthError("");
    try {
      const res = await fetch(probe ? "/api/health?probe=1" : "/api/health", {
        cache: "no-store",
      });
      if (!res.ok) {
        setHealthError(`Health check returned HTTP ${res.status}.`);
        return;
      }
      const data = (await res.json()) as HealthResponse;
      setHealth(data);
    } catch {
      setHealthError("Could not reach /api/health.");
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth(false);
  }, [loadHealth]);

  const runRouterTest = async () => {
    const q = testQuestion.trim();
    if (!q || testingRouter) return;
    setTestingRouter(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/ai/fallback-ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = (await res.json()) as RouterTestResponse;
      setTestResult(data);
    } catch {
      setTestResult({ ok: false, message: "Network error calling /api/ai/fallback-ask." });
    } finally {
      setTestingRouter(false);
    }
  };

  const containerClass = isDark
    ? "bg-[#2A1D14] border-[#5C3A21] text-amber-50"
    : "bg-[#EFE5D0] border-[#CBB89D] text-[#2A1A10]";
  const dividerClass = isDark ? "border-amber-200/10" : "border-[#CBB89D]/70";
  const mutedClass = isDark ? "text-amber-100/70" : "text-[#5C3A21]/80";

  return (
    <section className={`w-full rounded-2xl border p-4 space-y-4 ${containerClass}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <Activity className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <span>Multi-Provider AI Fallback Router</span>
          </h3>
          <p className={`mt-1 text-xs leading-relaxed ${mutedClass}`}>
            Reads server-side Secrets in strict priority order for Halakha &amp; Torah Q&amp;A.
            {health && (
              <>
                {" "}
                <span className="tabular-nums">
                  {health.configuredCount}/{health.totalChatProviders}
                </span>{" "}
                chat providers configured.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/voice-assistant"
            className={`inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
              isDark
                ? "border-amber-300/25 text-amber-200 hover:bg-amber-500/10"
                : "border-[#8B5A2B]/30 text-[#5C3A21] hover:bg-white/60"
            }`}
          >
            Open Voice Assistant
          </a>

          <button
            type="button"
            data-testid="ai-router-check-btn"
            onClick={() => void loadHealth(true)}
            disabled={loadingHealth}
            className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
              isDark
                ? "border-amber-300/35 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25"
                : "border-[#8B5A2B]/40 bg-white/80 text-[#3B2314] hover:bg-white"
            }`}
          >
            {loadingHealth ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Check Providers</span>
          </button>
        </div>
      </div>

      {healthError && <p className="text-xs text-rose-400">{healthError}</p>}

      {health && (
        <div className={`divide-y border-t ${dividerClass}`}>
          {health.providers.map((item) => {
            const statusText = !item.configured
              ? "Missing key"
              : item.reachable === true
                ? "Reachable"
                : item.reachable === false
                  ? `Unreachable${item.note ? ` (${item.note})` : ""}`
                  : "Configured";
            const statusColor = !item.configured
              ? mutedClass
              : item.reachable === true
                ? isDark
                  ? "text-emerald-300"
                  : "text-emerald-700"
                : item.reachable === false
                  ? isDark
                    ? "text-rose-300"
                    : "text-rose-700"
                  : isDark
                    ? "text-amber-200"
                    : "text-[#6B4226]";

            return (
              <div
                key={item.providerId}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold">
                    {item.role === "reranker" ? "" : `${item.priority}. `}
                    {item.providerName}
                  </span>
                  <span className={`mx-1.5 ${mutedClass}`} aria-hidden="true">
                    ·
                  </span>
                  <span className={mutedClass}>{item.model}</span>
                </div>
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className={statusColor}>{statusText}</span>
                  {typeof item.latencyMs === "number" && (
                    <span className={mutedClass}>· {item.latencyMs}ms</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className={`border-t pt-3 space-y-2.5 ${dividerClass}`}>
        <label htmlFor="ai-router-test-input" className="block text-xs font-semibold">
          Test Fallback Router
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id="ai-router-test-input"
            type="text"
            value={testQuestion}
            onChange={(e) => setTestQuestion(e.target.value)}
            placeholder="Ask a Halakha or Torah question..."
            className={`h-10 flex-1 min-w-0 rounded-xl border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
              isDark
                ? "border-white/15 bg-black/30 text-amber-50 placeholder:text-amber-200/40"
                : "border-[#CBB89D] bg-white text-[#2A1A10] placeholder:text-[#5C3A21]/50"
            }`}
          />
          <button
            type="button"
            data-testid="ai-router-test-btn"
            onClick={() => void runRouterTest()}
            disabled={testingRouter || !testQuestion.trim()}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-500 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
          >
            {testingRouter ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Run Test</span>
          </button>
        </div>

        {testResult && (
          <div className={`border-t pt-2.5 text-xs space-y-1.5 ${dividerClass}`}>
            {testResult.ok ? (
              <>
                <div className={`tabular-nums ${mutedClass}`}>
                  <span>{testResult.providerName}</span>
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span>{testResult.modelUsed}</span>
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span>fallbacks: {testResult.fallbackCount ?? 0}</span>
                  {typeof testResult.latencyMs === "number" && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span>{testResult.latencyMs}ms</span>
                    </>
                  )}
                </div>
                <p className="leading-relaxed whitespace-pre-wrap">{testResult.answer}</p>
              </>
            ) : (
              <p className={isDark ? "text-rose-300" : "text-rose-700"}>
                {testResult.message || testResult.error || "Router test failed."}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
