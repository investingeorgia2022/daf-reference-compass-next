// @vitest-environment node
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emitChavrutaDoWorkerEntry } from '@/server/viteChavrutaDoPlugin';

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('Cloudflare Durable Object Worker entry generation', () => {
  it('exports both Durable Object classes and preserves ordered migrations', () => {
    const root = mkdtempSync(join(tmpdir(), 'torah-do-build-'));
    temporaryDirectories.push(root);
    const ssr = join(root, '_ssr');
    mkdirSync(ssr, { recursive: true });
    writeFileSync(join(root, 'index.mjs'), 'export default {};');
    writeFileSync(join(root, 'wrangler.json'), JSON.stringify({
      main: 'index.mjs',
      durable_objects: { bindings: [] },
      migrations: [],
    }));
    writeFileSync(
      join(ssr, 'durable-objects.mjs'),
      'export { ChavrutaRoomDurableObject, TorahRateLimitDurableObject };',
    );

    expect(emitChavrutaDoWorkerEntry(root)).toBe(true);

    const workerEntry = readFileSync(join(root, 'worker-entry.mjs'), 'utf8');
    expect(workerEntry).toContain('export { ChavrutaRoomDurableObject as ChavrutaRoomDurableObject }');
    expect(workerEntry).toContain('export { TorahRateLimitDurableObject as TorahRateLimitDurableObject }');
    expect(workerEntry).toContain('export default nitroWorker;');

    const config = JSON.parse(readFileSync(join(root, 'wrangler.json'), 'utf8')) as {
      durable_objects: { bindings: Array<{ name: string; class_name: string }> };
      migrations: Array<{ tag: string; new_sqlite_classes: string[] }>;
    };
    expect(config.durable_objects.bindings).toEqual([
      { name: 'CHAVRUTA_ROOMS', class_name: 'ChavrutaRoomDurableObject' },
      { name: 'TORAH_RATE_LIMITER_DO', class_name: 'TorahRateLimitDurableObject' },
    ]);
    expect(config.migrations).toEqual([
      { tag: 'v1', new_sqlite_classes: ['ChavrutaRoomDurableObject'] },
      { tag: 'v2', new_sqlite_classes: ['TorahRateLimitDurableObject'] },
    ]);
  });

  it('does not overwrite the Worker entry when a required class export is missing', () => {
    const root = mkdtempSync(join(tmpdir(), 'torah-do-build-missing-'));
    temporaryDirectories.push(root);
    const ssr = join(root, '_ssr');
    mkdirSync(ssr, { recursive: true });
    writeFileSync(join(root, 'index.mjs'), 'export default {};');
    writeFileSync(join(root, 'wrangler.json'), JSON.stringify({ main: 'index.mjs' }));
    writeFileSync(join(ssr, 'chavruta.mjs'), 'export class ChavrutaRoomDurableObject {}');

    expect(emitChavrutaDoWorkerEntry(root)).toBe(false);
  });
});
