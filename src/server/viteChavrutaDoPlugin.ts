import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

const DO_CLASS_NAME = "ChavrutaRoomDurableObject";

function findChunkExportingClass(ssrDir: string, className: string): string | null {
  if (!existsSync(ssrDir)) return null;
  const files = readdirSync(ssrDir).filter((f) => f.endsWith(".mjs") || f.endsWith(".js"));
  const exportPattern = new RegExp(
    `export\\s*\\{[^}]*\\b${className}\\b[^}]*\\}|export\\s+class\\s+${className}\\b`,
  );
  for (const file of files) {
    const content = readFileSync(join(ssrDir, file), "utf8");
    if (exportPattern.test(content)) {
      return file;
    }
  }
  return null;
}

function resolveExportAlias(chunkContent: string, className: string): string {
  const match = chunkContent.match(
    new RegExp(`export\\s*\\{[^}]*?\\b([A-Za-z0-9_$]+)\\s+as\\s+${className}\\b[^}]*\\}`),
  );
  if (match?.[1]) return className;
  return className;
}

export function emitChavrutaDoWorkerEntry(serverDirInput?: string): boolean {
  const serverDir = resolve(serverDirInput || join(process.cwd(), ".output/server"));
  const indexFile = join(serverDir, "index.mjs");
  const wranglerFile = join(serverDir, "wrangler.json");
  if (!existsSync(indexFile) || !existsSync(wranglerFile)) return false;

  const ssrDir = join(serverDir, "_ssr");
  const doChunk = findChunkExportingClass(ssrDir, DO_CLASS_NAME);
  if (!doChunk) {
    console.warn(
      `[chavruta-do-build] Could not locate compiled chunk exporting ${DO_CLASS_NAME} in ${ssrDir}`,
    );
    return false;
  }

  const chunkContent = readFileSync(join(ssrDir, doChunk), "utf8");
  const exportedName = resolveExportAlias(chunkContent, DO_CLASS_NAME);

  const workerEntryPath = join(serverDir, "worker-entry.mjs");
  const workerEntrySource = [
    'import nitroWorker from "./index.mjs";',
    `export { ${exportedName} } from "./_ssr/${doChunk}";`,
    "export default nitroWorker;",
    "",
  ].join("\n");
  writeFileSync(workerEntryPath, workerEntrySource, "utf8");

  const wranglerConfig = JSON.parse(readFileSync(wranglerFile, "utf8")) as Record<
    string,
    unknown
  >;
  wranglerConfig["main"] = "worker-entry.mjs";
  wranglerConfig["durable_objects"] = {
    bindings: [
      {
        name: "CHAVRUTA_ROOMS",
        class_name: DO_CLASS_NAME,
      },
    ],
  };
  wranglerConfig["migrations"] = [
    {
      tag: "v1",
      new_sqlite_classes: [DO_CLASS_NAME],
    },
  ];
  writeFileSync(wranglerFile, JSON.stringify(wranglerConfig, null, 2), "utf8");
  console.info(
    `[chavruta-do-build] Generated worker-entry.mjs exporting ${DO_CLASS_NAME} from _ssr/${doChunk}`,
  );
  return true;
}

interface NitroCompiledLike {
  options?: { output?: { serverDir?: string } };
}

interface NitroInstanceLike {
  hooks: {
    hook(name: "compiled", cb: (instance: NitroCompiledLike) => void): void;
  };
}

/**
 * Nitro module that runs after Nitro finishes writing `.output/server/index.mjs`
 * and `.output/server/wrangler.json`, emitting `worker-entry.mjs` so Cloudflare
 * Workers exports `ChavrutaRoomDurableObject` alongside the default fetch handler.
 */
export function chavrutaDurableObjectNitroModule(): (nitro: NitroInstanceLike) => void {
  return (nitro: NitroInstanceLike) => {
    nitro.hooks.hook("compiled", (instance: NitroCompiledLike) => {
      emitChavrutaDoWorkerEntry(instance?.options?.output?.serverDir);
    });
  };
}

/**
 * Vite fallback plugin (kept for direct Vite builds outside Nitro's compiled hook).
 */
export function chavrutaDurableObjectBuildPlugin(): Plugin {
  return {
    name: "chavruta:durable-object-worker-entry",
    apply: "build",
    closeBundle() {
      emitChavrutaDoWorkerEntry();
    },
  };
}
