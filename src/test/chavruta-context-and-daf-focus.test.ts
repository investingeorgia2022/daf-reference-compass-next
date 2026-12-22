import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHAVRUTA_MAX_SILENT_CONTEXT_CHARS,
  CHAVRUTA_SAVED_SOURCES_STORAGE_KEY,
  formatAttachedSourcesForPrompt,
  getDafFocusCategoryLabel,
  loadDafSyncEnabled,
  loadSavedContextSources,
  normalizeDafFocusCategory,
  persistSavedContextSources,
  sanitizeContextSource,
  saveDafSyncEnabled,
  validateDafFocusArgs,
  type AttachedContextSource,
} from '../features/chavruta/contextTextTypes';
import { extractDocumentTextFromFile } from '../features/chavruta/documentTextExtractor';
import { FOCUS_DAF_SECTION_TOOL_NAME } from '../features/chavruta/chavrutaPrompt';
import { processLiveToolCalls } from '../server/chavrutaLiveBridge';

function makeSource(overrides: Partial<AttachedContextSource> = {}): AttachedContextSource {
  const base: AttachedContextSource = {
    id: overrides.id ?? 'src-1',
    title: overrides.title ?? 'ჩანაწერი თემაზე',
    sourceType: overrides.sourceType ?? 'paste',
    wordCount: overrides.wordCount ?? 42,
    charCount: overrides.charCount ?? 260,
    linkedFolioLabel: overrides.linkedFolioLabel ?? 'ברכות ב עמוד א',
    previewText: overrides.previewText ?? 'სამუშაო ნაწყვეტი განსახილველ თემაზე.',
    analysis: overrides.analysis ?? {
      summary: 'ძირითადი არგუმენტი დროის განსაზღვრებას უკავშირდება.',
      keyTheses: ['თეზისი ერთი'],
      connectionsToTopic: ['უკავშირდება რაშის განმარტებას'],
      tensionsOrQuestions: ['არის თუ არა ეს დამოუკიდებელი მოსაზრება?'],
      keyTerms: ['זמן קריאת שמע'],
      relevantExcerpts: ['ציטוט קצר לדוגמה'],
    },
    enabled: overrides.enabled ?? true,
    savedLocally: overrides.savedLocally ?? false,
    createdAt: overrides.createdAt ?? 1_700_000_000_000,
  };
  if (overrides.focusNote !== undefined) base.focusNote = overrides.focusNote;
  if (overrides.addedByName !== undefined) base.addedByName = overrides.addedByName;
  return base;
}

describe('chavruta daf focus helpers', () => {
  it('normalizes English, Hebrew, and Georgian section names', () => {
    expect(normalizeDafFocusCategory('rashi')).toBe('rashi');
    expect(normalizeDafFocusCategory('רשי')).toBe('rashi');
    expect(normalizeDafFocusCategory('რაში')).toBe('rashi');

    expect(normalizeDafFocusCategory('tosafot')).toBe('tosafot');
    expect(normalizeDafFocusCategory('תוספות')).toBe('tosafot');
    expect(normalizeDafFocusCategory('თოსაფოთი')).toBe('tosafot');

    expect(normalizeDafFocusCategory('mishnah')).toBe('mishnah');
    expect(normalizeDafFocusCategory('מתניתין')).toBe('mishnah');
    expect(normalizeDafFocusCategory('მიშნა')).toBe('mishnah');

    expect(normalizeDafFocusCategory('gemara')).toBe('gemara');
    expect(normalizeDafFocusCategory('גמרא')).toBe('gemara');
    expect(normalizeDafFocusCategory('გემარა')).toBe('gemara');

    expect(normalizeDafFocusCategory('masoret')).toBe('masoret');
    expect(normalizeDafFocusCategory('ein-mishpat')).toBe('ein_mishpat');
    expect(normalizeDafFocusCategory('torah or')).toBe('torah_or');
    expect(normalizeDafFocusCategory('גיליון הש״ס')).toBe('gilyon');
    expect(normalizeDafFocusCategory('unknown-section')).toBeNull();
  });

  it('validates focus_daf_section args safely', () => {
    expect(validateDafFocusArgs(undefined)).toEqual({ ok: false, reason: 'missing_args' });
    expect(validateDafFocusArgs({ category: 'invalid' })).toEqual({
      ok: false,
      reason: 'invalid_category',
    });

    const okFocus = validateDafFocusArgs({
      category: 'თოსაფოთი',
      query: '  מאימתי   קורין  ',
      label: 'תוספות ד״ה מאימתי',
      action: 'focus',
    });
    expect(okFocus).toEqual({
      ok: true,
      category: 'tosafot',
      query: 'מאימתי קורין',
      label: 'תוספות ד״ה מאימתי',
      action: 'focus',
    });

    const okReturn = validateDafFocusArgs({ action: 'return' });
    expect(okReturn).toEqual({
      ok: true,
      category: 'gemara',
      action: 'return',
    });

    expect(getDafFocusCategoryLabel('rashi', 'ka')).toBe('რაში');
    expect(getDafFocusCategoryLabel('tosafot', 'en')).toBe('Tosafot');
  });

  it('processes focus_daf_section live tool calls', () => {
    const emitted: Array<Record<string, unknown>> = [];
    const responses = processLiveToolCalls(
      [
        {
          id: 'call-1',
          name: FOCUS_DAF_SECTION_TOOL_NAME,
          args: { category: 'rashi', query: 'משעה שהכהנים', label: 'Rashi' },
        },
        {
          id: 'call-2',
          name: FOCUS_DAF_SECTION_TOOL_NAME,
          args: { category: 'bogus_section' },
        },
        {
          id: 'call-3',
          name: FOCUS_DAF_SECTION_TOOL_NAME,
          args: { action: 'return' },
        },
      ],
      (evt) => emitted.push(evt)
    );

    expect(emitted).toEqual([
      {
        type: 'focus_daf_section',
        category: 'rashi',
        query: 'משעה שהכהנים',
        label: 'Rashi',
        action: 'focus',
      },
      {
        type: 'focus_daf_section',
        category: 'gemara',
        action: 'return',
      },
    ]);
    expect(responses[0]?.response).toMatchObject({ result: 'ok', category: 'rashi', action: 'focus' });
    expect(responses[1]?.response).toMatchObject({ result: 'rejected', reason: 'invalid_category' });
    expect(responses[2]?.response).toMatchObject({ result: 'ok', action: 'return' });
  });
});

describe('chavruta attached context helpers & storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('emits silent clear notice when no sources are enabled', () => {
    expect(formatAttachedSourcesForPrompt([])).toContain('NO SUPPLEMENTARY TEXTS ACTIVE');
    expect(formatAttachedSourcesForPrompt([makeSource({ enabled: false })])).toContain(
      'NO SUPPLEMENTARY TEXTS ACTIVE'
    );
  });

  it('formats enabled sources with epistemic boundary and respects max cap', () => {
    const hugeSummary = 'א'.repeat(CHAVRUTA_MAX_SILENT_CONTEXT_CHARS + 5000);
    const out = formatAttachedSourcesForPrompt([
      makeSource({
        title: 'სტატია',
        analysis: {
          summary: hugeSummary,
          keyTheses: ['თეზისი'],
          connectionsToTopic: ['კავშირი'],
          tensionsOrQuestions: ['კითხვა'],
          keyTerms: ['термин'],
          relevantExcerpts: ['ციტატა'],
        },
      }),
    ]);

    expect(out).toContain('სტატია');
    expect(out.length).toBeLessThanOrEqual(CHAVRUTA_MAX_SILENT_CONTEXT_CHARS + 200);
  });

  it('sanitizes and persists only locally-saved context sources', () => {
    expect(sanitizeContextSource(null)).toBeNull();
    expect(sanitizeContextSource({ title: 'no id' })).toBeNull();

    const sessionOnly = makeSource({ id: 'session-1', savedLocally: false });
    const savedLocal = makeSource({ id: 'local-1', savedLocally: true, title: 'შენახული წყარო' });

    const res = persistSavedContextSources([sessionOnly, savedLocal]);
    expect(res.ok).toBe(true);

    const loaded = loadSavedContextSources();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.id).toBe('local-1');
    expect(loaded[0]?.title).toBe('შენახული წყარო');

    window.localStorage.setItem(CHAVRUTA_SAVED_SOURCES_STORAGE_KEY, '{bad-json');
    expect(loadSavedContextSources()).toEqual([]);
  });

  it('persists daf sync toggle preference', () => {
    expect(loadDafSyncEnabled()).toBe(true);
    saveDafSyncEnabled(false);
    expect(loadDafSyncEnabled()).toBe(false);
    saveDafSyncEnabled(true);
    expect(loadDafSyncEnabled()).toBe(true);
  });

  it('extracts UTF-8 text files and rejects unsupported or empty files', async () => {
    const validFile = new File(['გამარჯობა\n\nשלום עולם'], 'note.txt', { type: 'text/plain' });
    const okRes = await extractDocumentTextFromFile(validFile);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.sourceType).toBe('txt');
      expect(okRes.text).toContain('გამარჯობა');
      expect(okRes.text).toContain('שלום עולם');
    }

    const unsupported = new File(['abc'], 'archive.zip', { type: 'application/zip' });
    const badType = await extractDocumentTextFromFile(unsupported);
    expect(badType.ok).toBe(false);
    if (!badType.ok) expect(badType.code).toBe('unsupported_type');

    const empty = new File(['   \n  '], 'empty.md', { type: 'text/markdown' });
    const emptyRes = await extractDocumentTextFromFile(empty);
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) expect(emptyRes.code).toBe('empty_text');
  });
});
