import { loadEnv, type Plugin } from "vite";
import { WebSocketServer, type WebSocket } from "ws";
import type { IncomingMessage } from "node:http";
import type { LiveBridgeClientSocket } from "./chavrutaLiveBridge";

const CHAVRUTA_WS_PATH = "/api/chavruta/live-ws";
const CHAVRUTA_ROOM_WS_PATH = "/api/chavruta/room-ws";

function firstHeader(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return null;
}

function adaptNodeWs(ws: WebSocket): LiveBridgeClientSocket {
  return {
    send(data: string) {
      if (ws.readyState === ws.OPEN) {
        ws.send(data);
      }
    },
    close(code?: number, reason?: string) {
      try {
        if (ws.readyState === ws.OPEN || ws.readyState === ws.CONNECTING) {
          ws.close(code, reason);
        }
      } catch {
        // Ignore close errors
      }
    },
    onMessage(handler: (raw: string) => void) {
      ws.on("message", (data, isBinary) => {
        if (isBinary) return;
        handler(typeof data === "string" ? data : data.toString("utf8"));
      });
    },
    onClose(handler: () => void) {
      ws.on("close", () => handler());
      ws.on("error", () => handler());
    },
  };
}

export function chavrutaLiveWsDevPlugin(): Plugin {
  return {
    name: "chavruta:live-ws-bridge",
    apply: "serve",
    configureServer(server) {
      const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

      const onUpgrade = (req: IncomingMessage, socket: import("node:stream").Duplex, head: Buffer) => {
        const rawUrl = req.url ?? "";
        let parsed: URL;
        try {
          parsed = new URL(rawUrl, "http://localhost");
        } catch {
          return;
        }
        const isLiveWs = parsed.pathname === CHAVRUTA_WS_PATH;
        const isRoomWs = parsed.pathname === CHAVRUTA_ROOM_WS_PATH;
        if (!isLiveWs && !isRoomWs) return;

        void (async () => {
          try {
            const bridge = (await server.ssrLoadModule(
              "/src/server/chavrutaLiveBridge.ts",
            )) as typeof import("./chavrutaLiveBridge");

            const origin = firstHeader(req.headers.origin);
            const host = firstHeader(req.headers.host);
            const forwardedHost = firstHeader(req.headers["x-forwarded-host"]);
            if (!bridge.isAllowedWsOrigin(origin, host, forwardedHost)) {
              bridge.logWsOriginRejection(origin);
              socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
              socket.destroy();
              return;
            }

            const envFromFile = loadEnv(server.config.mode, process.cwd(), "");
            const serverKey = (
              process.env["GEMINI_API_KEY"] ||
              envFromFile["GEMINI_API_KEY"] ||
              ""
            ).trim();

            if (isRoomWs) {
              const roomHubMod = (await server.ssrLoadModule(
                "/src/server/chavrutaRoomHub.ts",
              )) as typeof import("./chavrutaRoomHub");
              // Ensure room persistence and LiveKit env vars from .env are visible in dev
              for (const k of [
                "LIVEKIT_URL",
                "LIVEKIT_API_KEY",
                "LIVEKIT_API_SECRET",
                "SUPABASE_URL",
                "SUPABASE_SERVICE_ROLE_KEY",
                "CHAVRUTA_ROOM_WS_RELAY_URL",
                "CHAVRUTA_ROOM_HTTP_RELAY_URL",
              ]) {
                if (!process.env[k] && envFromFile[k]) {
                  process.env[k] = envFromFile[k];
                }
              }
              wss.handleUpgrade(req, socket, head, (ws) => {
                const adapter = adaptNodeWs(ws);
                void roomHubMod
                  .getChavrutaRoomHub()
                  .attachSocketAsync(adapter, {
                    roomId: parsed.searchParams.get("roomId"),
                    participantId: parsed.searchParams.get("participantId"),
                    token: parsed.searchParams.get("token"),
                    apiKeyOverride: serverKey || null,
                  })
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
              });
              return;
            }

            wss.handleUpgrade(req, socket, head, (ws) => {
              bridge.attachChavrutaLiveBridge(adaptNodeWs(ws), {
                voice: parsed.searchParams.get("voice"),
                model: parsed.searchParams.get("model"),
                lang: parsed.searchParams.get("lang"),
                level: parsed.searchParams.get("level"),
                apiKeyOverride: serverKey || null,
              });
            });
          } catch (err) {
            console.error("[chavruta-live-ws] upgrade error:", err);
            try {
              socket.write("HTTP/1.1 500 Internal Server Error\r\nConnection: close\r\n\r\n");
              socket.destroy();
            } catch {
              // ignore
            }
          }
        })();
      };

      server.httpServer?.on("upgrade", onUpgrade);
      server.httpServer?.once("close", () => {
        server.httpServer?.off("upgrade", onUpgrade);
        wss.close();
      });
    },
  };
}
