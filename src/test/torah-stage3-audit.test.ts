import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DAILY_HALACHA_TOPICS } from '@/features/torahAi/dailyHalachotCatalog';
import { parseTorahSseStream } from '@/features/torahAi/torahAiClient';
import { extractCandidateRefs } from '@/server/torahRetrieval';
import {
  streamTorahAiResponse,
  TorahProviderError,
  type ResolvedTorahProvider,
} from '@/server/torahAiStream';

describe('Stage 3.1 — Production Readiness Audit Regressions', () => {
  it('ensures every dailyHalachotCatalog canonical ref and prompt matches extractCandidateRefs directly', () => {
    for (const topic of DAILY_HALACHA_TOPICS) {
      expect(topic.canonicalRefs.length).toBeGreaterThanOrEqual(1);
      const extractedFromEn = extractCandidateRefs(topic.prompt.en);
      expect(extractedFromEn.length).toBeGreaterThanOrEqual(1);
      for (const expectedRef of topic.canonicalRefs) {
        const matched = extractedFromEn.some(
          (cand) => cand.toLowerCase() === expectedRef.toLowerCase(),
        );
        expect(matched, `Expected "${expectedRef}" in extracted ${JSON.stringify(extractedFromEn)}`).toBe(
          true,
        );
      }
    }
  });

  it('stops Gemini fallback immediately when external AbortSignal is already or becomes aborted', async () => {
    const abortCtrl = new AbortController();
    const fetchMock = vi.fn().mockImplementation(async () => {
      abortCtrl.abort();
      throw new DOMException('Aborted', 'AbortError');
    });

    const provider: ResolvedTorahProvider = {
      provider: 'gemini',
      apiKey: 'fake-key',
      source: 'system',
      model: 'gemini-2.5-flash',
      geminiUser: {
        key: 'fake-key',
        mode: 'auto',
        fixedModel: 'gemini-2.5-flash',
        complexModel: '',
      },
    };

    const chunks: string[] = [];
    for await (const chunk of streamTorahAiResponse({
      provider,
      systemPrompt: 'sys',
      history: [],
      question: 'Berakhot 2a',
      signal: abortCtrl.signal,
      fetchImpl: fetchMock as unknown as typeof fetch,
    })) {
      chunks.push(chunk);
    }

    expect(chunks).toEqual([]);
    // Must NOT fall back to a second Gemini model after client abort
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps OpenAI stream abort/timeout errors to TorahProviderError(504, provider_timeout)', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('network timeout'));
    const provider: ResolvedTorahProvider = {
      provider: 'openai',
      apiKey: 'fake-openai-key',
      source: 'system',
      model: 'gpt-4.1-mini',
    };

    const run = async () => {
      for await (const _chunk of streamTorahAiResponse({
        provider,
        systemPrompt: 'sys',
        history: [],
        question: 'Shabbat warming',
        fetchImpl: fetchMock as unknown as typeof fetch,
      })) {
        // noop
      }
    };

    await expect(run()).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof TorahProviderError &&
        err.status === 504 &&
        err.code === 'provider_timeout',
    );
  });

  it('ignores malformed SSE JSON frames while delivering subsequent valid sources and done events', async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {BROKEN_JSON\n\n'));
        controller.enqueue(encoder.encode('data: {"type":"delta","text":"Ok "}\n\n'));
        controller.enqueue(encoder.encode('data: {"type":"done"}\n\n'));
        controller.close();
      },
    });
    const events: string[] = [];
    await parseTorahSseStream(new Response(body), (ev) => events.push(ev.type));
    expect(events).toEqual(['delta', 'done']);
  });

  it('verifies Stage 3 migration drops all ruling_kind CHECK constraints via loop and revokes anon/public access', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261223150000_stage3_learning_modes.sql',
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');
    expect(sql).toContain('for c_row in');
    expect(sql).toContain('end loop;');
    expect(sql).toContain('revoke all on public.torah_learning_progress from anon, public;');
    expect(sql).toContain('grant select, insert, update, delete on public.torah_learning_progress to authenticated;');
    expect(sql).toContain('auth.uid() = user_id');
    expect(sql.toLowerCase()).not.toContain('using (true)');
  });
});
