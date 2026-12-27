import "./lib/error-capture";

import { consumeLastCapturedError, isAbortError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import {
  CHAVRUTA_LIVE_WS_PATH,
  attachChavrutaLiveBridge,
  isAllowedWsOrigin,
  logWsOriginRejection,
  type LiveBridgeClientSocket,
} from "./server/chavrutaLiveBridge";
import { registerChavrutaRuntimeEnv } from "./server/chavrutaRoomStore";
import { routeRoomWsToDurableObject } from "./server/chavrutaRoomDO";

export { ChavrutaRoomDurableObject } from "./server/chavrutaRoomDO";
export { TorahRateLimitDurableObject } from "./server/torahRateLimitDO";

interface WorkersWebSocket {
  accept: () => void;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
  addEventListener: (
    type: string,
    listener: (event: { data?: unknown }) => void,
  ) => void;
}

type WebSocketPairConstructor = new () => { 0: WorkersWebSocket; 1: WorkersWebSocket };

function getEnvString(env: unknown, key: string): string | undefined {
  if (env && typeof env === "object") {
    const val = (env as Record<string, unknown>)[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  const procObj =
    typeof globalThis !== "undefined" && "process" in globalThis
      ? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
      : undefined;
  const procVal = procObj?.env?.[key];
  return typeof procVal === "string" && procVal.trim().length > 0
    ? procVal.trim()
    : undefined;
}

async function tryHandleChavrutaLiveUpgrade(
  request: Request,
  env: unknown,
): Promise<Response | null> {
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return null;
  let parsed: URL;
  try {
    parsed = new URL(request.url);
  } catch {
    return null;
  }
  const isLiveWs = parsed.pathname === CHAVRUTA_LIVE_WS_PATH;
  const isRoomWs = parsed.pathname === "/api/chavruta/room-ws";
  if (!isLiveWs && !isRoomWs) return null;

  if (
    !isAllowedWsOrigin(
      request.headers.get("origin"),
      request.headers.get("host"),
      request.headers.get("x-forwarded-host"),
      env,
    )
  ) {
    logWsOriginRejection(request.headers.get("origin"));
    return new Response("Forbidden", { status: 403 });
  }

  if (isRoomWs) {
    const doResponse = await routeRoomWsToDurableObject(request, env);
    if (doResponse) return doResponse;
  }

  const roomRelayBase = isRoomWs
    ? getEnvString(env, "CHAVRUTA_ROOM_WS_RELAY_URL")
    : undefined;
  if (isRoomWs && roomRelayBase) {
    try {
      const relayUrl = new URL(roomRelayBase);
      const isDifferentTarget =
        relayUrl.host.toLowerCase() !== parsed.host.toLowerCase() ||
        relayUrl.pathname !== parsed.pathname;
      if (isDifferentTarget) {
        relayUrl.search = parsed.search;
        return new Response(null, {
          status: 307,
          headers: {
            Location: relayUrl.toString(),
            "Cache-Control": "no-store",
          },
        });
      }
    } catch {
      // Fall through if relay URL is malformed
    }
  }

  const WebSocketPairCtor = (globalThis as { WebSocketPair?: WebSocketPairConstructor })
    .WebSocketPair;
  if (typeof WebSocketPairCtor !== "function") {
    const relayBase = isRoomWs
      ? roomRelayBase
      : getEnvString(env, "CHAVRUTA_LIVE_WS_RELAY_URL");
    if (relayBase) {
      try {
        const relayUrl = new URL(relayBase);
        relayUrl.search = parsed.search;
        return new Response(null, {
          status: 307,
          headers: {
            Location: relayUrl.toString(),
            "Cache-Control": "no-store",
          },
        });
      } catch {
        // Fall through to 503 if relay URL is malformed
      }
    }

    return new Response(
      JSON.stringify({
        error: isRoomWs ? "room_ws_runtime_unsupported" : "live_ws_runtime_unsupported",
        message: isRoomWs
          ? "Multi-user room WebSockets require a stateful WS runtime (Node.js server, Cloudflare Workers, or CHAVRUTA_ROOM_WS_RELAY_URL)."
          : "WebSocketPair is unavailable in this runtime. Configure CHAVRUTA_LIVE_WS_RELAY_URL or run on Cloudflare Workers.",
      }),
      {
        status: 503,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
          "x-chavruta-ws-relay-required": "1",
        },
      },
    );
  }

  const pair = new WebSocketPairCtor();
  const client = pair[0];
  const server = pair[1];
  server.accept();

  const adapter: LiveBridgeClientSocket = {
    send(data: string) {
      server.send(data);
    },
    close(code?: number, reason?: string) {
      try {
        server.close(code, reason);
      } catch {
        // Ignore close errors
      }
    },
    onMessage(handler: (raw: string) => void) {
      server.addEventListener("message", (event) => {
        if (typeof event.data === "string") {
          handler(event.data);
        }
      });
    },
    onClose(handler: () => void) {
      server.addEventListener("close", () => handler());
      server.addEventListener("error", () => handler());
    },
  };

  const envKey = getEnvString(env, "GEMINI_API_KEY");

  if (isRoomWs) {
    void import("./server/chavrutaRoomHub")
      .then((mod) =>
        mod.getChavrutaRoomHub().attachSocketAsync(adapter, {
          roomId: parsed.searchParams.get("roomId"),
          participantId: parsed.searchParams.get("participantId"),
          token: parsed.searchParams.get("token"),
          apiKeyOverride: envKey ?? null,
          env,
        }),
      )
      .catch((err) => {
        console.error(
          "[chavruta-room-ws] attach error:",
          err instanceof Error ? err.message : "unknown",
        );
        try {
          adapter.send(
            JSON.stringify({
              type: "error",
              code: "room_store_unavailable",
              message: "Room storage is temporarily unavailable.",
            }),
          );
        } catch {
          // Ignore send errors
        }
        adapter.close(1011, "room_store_unavailable");
      });
  } else {
    attachChavrutaLiveBridge(adapter, {
      voice: parsed.searchParams.get("voice"),
      model: parsed.searchParams.get("model"),
      lang: parsed.searchParams.get("lang"),
      level: parsed.searchParams.get("level"),
      apiKeyOverride: envKey ?? null,
    });
  }

  return new Response(null, {
    status: 101,
    webSocket: client,
  } as ResponseInit);
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(
  response: Response,
  request: Request,
): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const captured = consumeLastCapturedError();
  if (request.signal?.aborted || isAbortError(captured)) {
    return new Response(null, { status: 499 });
  }

  console.error(captured ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    if (request.signal?.aborted) {
      return new Response(null, { status: 499 });
    }
    try {
      registerChavrutaRuntimeEnv(env);
      const wsResponse = await tryHandleChavrutaLiveUpgrade(request, env);
      if (wsResponse) return wsResponse;
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response, request);
    } catch (error) {
      const captured = consumeLastCapturedError();
      if (request.signal?.aborted || isAbortError(error) || isAbortError(captured)) {
        return new Response(null, { status: 499 });
      }
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
