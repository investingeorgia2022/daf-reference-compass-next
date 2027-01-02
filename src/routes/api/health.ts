import { createFileRoute } from "@tanstack/react-router";
import { checkProvidersHealth, mergeRuntimeEnv } from "@/server/aiFallbackRouter";
import { ensureChavrutaRuntimeEnv } from "@/server/chavrutaRoomStore";
import { isAllowedRequestOrigin } from "@/server/geminiRouter";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const requestEnv = await ensureChavrutaRuntimeEnv(request);
        const url = new URL(request.url);
        const probe =
          url.searchParams.get("probe") === "1" || url.searchParams.get("probe") === "true";

        if (probe && !isAllowedRequestOrigin(request, requestEnv)) {
          return Response.json({ ok: false, error: "origin_forbidden" }, { status: 403 });
        }

        const health = await checkProvidersHealth({
          probe,
          env: mergeRuntimeEnv(requestEnv as Record<string, unknown>),
        });

        return Response.json(health, {
          status: 200,
          headers: { "cache-control": "no-store" },
        });
      },
    },
  },
});
