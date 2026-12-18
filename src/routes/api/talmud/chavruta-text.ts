import { createFileRoute } from "@tanstack/react-router";
import { fetchLiveChavrutaDataset } from "@/server/chavrutaBookParser";

export const Route = createFileRoute("/api/talmud/chavruta-text")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const tractate = url.searchParams.get("tractate") || "";
        const daf = url.searchParams.get("daf") || "";

        if (!tractate.trim() || !daf.trim()) {
          return new Response(
            JSON.stringify({ error: "Missing tractate or daf parameter" }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }

        if (request.signal?.aborted) {
          return new Response(null, { status: 499 });
        }

        try {
          const data = await fetchLiveChavrutaDataset(tractate, daf, request.signal);
          if (!data) {
            return new Response(
              JSON.stringify({ error: "Perush Chavruta not found for requested daf" }),
              { status: 404, headers: { "Content-Type": "application/json" } },
            );
          }

          return new Response(JSON.stringify(data), {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=3600, s-maxage=86400",
            },
          });
        } catch {
          if (request.signal?.aborted) {
            return new Response(null, { status: 499 });
          }
          return new Response(
            JSON.stringify({ error: "Failed to load Perush Chavruta" }),
            { status: 504, headers: { "Content-Type": "application/json" } },
          );
        }
      },
    },
  },
});
