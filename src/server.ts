import "./lib/error-capture";

import { consumeLastCapturedError, isAbortError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import {
  CHAVRUTA_LIVE_WS_PATH,
  attachChavrutaLiveBridge,
  isAllowedWsOrigin,
  type LiveBridgeClientSocket,
} from "./server/chavrutaLiveBridge";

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

function tryHandleChavrutaLiveUpgrade(request: Request, env: unknown): Response | null {
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return null;
  let parsed: URL;
  try {
    parsed = new URL(request.url);
  } catch {
    return null;
  }
  if (parsed.pathname !== CHAVRUTA_LIVE_WS_PATH) return null;

  if (
    !isAllowedWsOrigin(
      request.headers.get("origin"),
      request.headers.get("host"),
      request.headers.get("x-forwarded-host"),
    )
  ) {
    return new Response("Forbidden", { status: 403 });
  }

  const WebSocketPairCtor = (globalThis as { WebSocketPair?: WebSocketPairConstructor })
    .WebSocketPair;
  if (typeof WebSocketPairCtor !== "function") {
    return new Response("WebSocket upgrade unavailable in this runtime", { status: 501 });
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

  const envObj =
    env && typeof env === "object" ? (env as Record<string, unknown>) : undefined;
  const envKey =
    typeof envObj?.["GEMINI_API_KEY"] === "string"
      ? envObj["GEMINI_API_KEY"]
      : undefined;

  attachChavrutaLiveBridge(adapter, {
    voice: parsed.searchParams.get("voice"),
    model: parsed.searchParams.get("model"),
    lang: parsed.searchParams.get("lang"),
    apiKeyOverride: envKey ?? null,
  });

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
      const wsResponse = tryHandleChavrutaLiveUpgrade(request, env);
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
