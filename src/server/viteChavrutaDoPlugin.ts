import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

const DO_CLASSES = [
  "ChavrutaRoomDurableObject",
  "TorahRateLimitDurableObject",
] as const;

function findChunkExportingClass(ssrDir: string, className: string): string | null {
  if (!existsSync(ssrDir)) return null;
  const files = readdirSync(ssrDir).filter((f) => f.endsWith(".mjs") || f.endsWith(".js"));
  const exportPattern = new RegExp(
    `export\\s*\\{[^}]*\\b${className}\\b[^}]*\\}|export\\s+class\\s+${className}\\b`,
  );
  for (const file of files) {
    const content = readFileSync(join(ssrDir, file), "utf8");
    if (exportPattern.test(content)) return file;
  }
  return null;
}

function resolveExportAlias(chunkContent: string, className: string): string {
  const match = chunkContent.match(
    new RegExp(`export\\s*\\{[^}]*?\\b([A-Za-z0-9_$]+)\\s+as\\s+${className}\\b[^}]*\\}`),
  );
  return match?.[1] ?? className;
}

export function emitChavrutaDoWorkerEntry(serverDirInput?: string): boolean {
  const serverDir = resolve(serverDirInput || join(process.cwd(), ".output/server"));
  const indexFile = join(serverDir, "index.mjs");
  const wranglerFile = join(serverDir, "wrangler.json");
  if (!existsSync(indexFile) || !existsSync(wranglerFile)) return false;

  const ssrDir = join(serverDir, "_ssr");
  const exports: Array<{ className: (typeof DO_CLASSES)[number]; chunk: string; exportedName: string }> = [];
  for (const className of DO_CLASSES) {
    const chunk = findChunkExportingClass(ssrDir, className);
    if (!chunk) {
      console.warn(`[durable-object-build] Could not locate compiled chunk exporting ${className} in ${ssrDir}`);
      return false;
    }
    const chunkContent = readFileSync(join(ssrDir, chunk), "utf8");
    exports.push({ className, chunk, exportedName: resolveExportAlias(chunkContent, className) });
  }

  const workerEntryPath = join(serverDir, "worker-entry.mjs");
  const workerEntrySource = [
    'import nitroWorker from "./index.mjs";',
    ...exports.map(({ chunk, exportedName, className }) =>
      `export { ${exportedName} as ${className} } from "./_ssr/${chunk}";`,
    ),
    "export default nitroWorker;",
    "",
  ].join("\\n");
  writeFileSync(workerEntryPath, workerEntrySource, "utf8");

  const wranglerConfig = JSON.parse(readFileSync(wranglerFile, "utf8")) as Record<string, unknown>;
  wranglerConfig["main"] = "worker-entry.mjs";
  wranglerConfig["durable_objects"] = {
    bindings: [
      { name: "CHAVRUTA_ROOMS", class_name: "ChavrutaRoomDurableObject" },
      { name: "TORAH_RATE_LIMITER_DO", class_name: "TorahRateLimitDurableObject" },
    ],
  };
  wranglerConfig["migrations"] = [
    { tag: "v1", new_sqlite_classes: ["ChavrutaRoomDurableObject"] },
    { tag: "v2", new_sqlite_classes: ["TorahRateLimitDurableObject"] },
  ];
  writeFileSync(wranglerFile, JSON.stringify(wranglerConfig, null, 2), "utf8");
  console.info(
    `[durable-object-build] Generated Worker entry with ${DO_CLASSES.join(" and ")} exports.`,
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
 * Nitro module that runs after Nitro finishes writing the Worker output,
 * exporting both the Chavruta room and shared Torah rate-limit Durable Objects.
 */
export function chavrutaDurableObjectNitroModule(): (nitro: NitroInstanceLike) => void {
  return (nitro: NitroInstanceLike) => {
    nitro.hooks.hook("compiled", (instance: NitroCompiledLike) => {
      emitChavrutaDoWorkerEntry(instance?.options?.output?.serverDir);
    });
  };
}

/** Vite fallback plugin (kept for direct Vite builds outside Nitro's compiled hook). */
export function chavrutaDurableObjectBuildPlugin(): Plugin {
  return {
    name: "chavruta:durable-object-worker-entry",
    apply: "build",
    closeBundle() {
      emitChavrutaDoWorkerEntry();
    },
  };
}
