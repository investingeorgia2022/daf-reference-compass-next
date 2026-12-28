// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... })
import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";
import { chavrutaLiveWsDevPlugin } from "./src/server/viteChavrutaWsPlugin";
import { chavrutaDurableObjectNitroModule } from "./src/server/viteChavrutaDoPlugin";

const PUBLIC_PDF_WORKERS = new Set([
  "/pdf.worker.min.mjs",
  "/pdf.worker.polyfilled.mjs",
]);

// Nitro emits Vercel static assets under .vercel/output/static, while the
// Cloudflare Worker adapter serves .output/public. Keep Workbox pointed at
// the actual adapter output so injectManifest precaches the built client files.
const PWA_OUTPUT_DIR = process.env.VERCEL === "1" ? ".vercel/output/static" : ".output/public";

function pdfWorkerDevServePlugin() {
  return {
    name: "pdf-worker-dev-serve",
    configureServer(server: {
      middlewares: {
        use: (
          fn: (
            req: { url?: string; method?: string },
            res: {
              statusCode: number;
              setHeader: (name: string, value: string) => void;
              end: (body?: unknown) => void;
            },
            next: () => void,
          ) => void,
        ) => void;
      };
    }) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? "";
        const pathname = rawUrl.split("?")[0] ?? "";
        if ((req.method === "GET" || req.method === "HEAD") && PUBLIC_PDF_WORKERS.has(pathname)) {
          const filePath = path.resolve(process.cwd(), "public", pathname.slice(1));
          if (fs.existsSync(filePath)) {
            res.statusCode = 200;
            res.setHeader("Content-Type", "text/javascript; charset=utf-8");
            res.setHeader("Cache-Control", "no-cache");
            if (req.method === "HEAD") {
              res.end();
            } else {
              fs.createReadStream(filePath).pipe(res as unknown as NodeJS.WritableStream);
            }
            return;
          }
        }
        next();
      });
    },
  };
}

export default defineConfig({
  nitro: {
    modules: [chavrutaDurableObjectNitroModule()],
    // PDF scans may take longer to return from the upstream archive.
    // Keep this limit scoped to the PDF route only.
    vercel: {
      functionRules: {
        "/api/talmud/vilna-pdf": {
          maxDuration: 60,
        },
      },
    },
  },
  vite: {
    build: {
      cssMinify: "lightningcss",
    },
    plugins: [
      pdfWorkerDevServePlugin(),
      chavrutaLiveWsDevPlugin(),
      VitePWA({
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.ts",
        outDir: PWA_OUTPUT_DIR,
        registerType: "autoUpdate",
        injectRegister: false,
        manifest: false,
        injectManifest: {
          globDirectory: PWA_OUTPUT_DIR,
          globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,webmanifest}"],
          globIgnores: [
            "**/assets/aistudio/**",
            "**/assets/rabbi/**",
            "**/pdfjs-cmaps/**",
            "**/pdfjs-fonts/**",
            "**/siddur-pdf/**",
            "**/tts-cache/**",
            "**/mediapipe-wasm/**",
            "sw.js",
            "sw.mjs",
          ],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        },
      }),
    ],
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
