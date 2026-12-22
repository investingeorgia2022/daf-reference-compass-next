// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... })
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";
import { chavrutaLiveWsDevPlugin } from "./src/server/viteChavrutaWsPlugin";
import { chavrutaDurableObjectNitroModule } from "./src/server/viteChavrutaDoPlugin";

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
    plugins: [
      chavrutaLiveWsDevPlugin(),
      VitePWA({
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.ts",
        outDir: ".output/public",
        registerType: "autoUpdate",
        injectRegister: false,
        manifest: false,
        injectManifest: {
          globDirectory: ".output/public",
          globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,webmanifest}"],
          globIgnores: [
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
