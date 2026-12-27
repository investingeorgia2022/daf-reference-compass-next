import { describe, expect, it } from 'vitest';
import { cleanText, sourceHash, validEmbedding, validProvenance, validPromotionRow, normalizeLicense } from '../../scripts/ingest-sefaria-corpus.mjs';

describe('Stage 12.1 corpus ingestion safety', () => {
  it('accepts only explicitly reusable licenses', () => {
    expect(normalizeLicense('CC0')).toBe('CC0');
    expect(normalizeLicense('CC-BY 4.0')).toBe('CC-BY');
    expect(normalizeLicense('CC-BY-ND 4.0')).toBeNull();
    expect(normalizeLicense('CC-BY-NC 4.0')).toBeNull();
    expect(normalizeLicense('Public Domain')).toBe('Public Domain');
    expect(normalizeLicense('CC-BY-NC')).toBeNull();
    expect(normalizeLicense('')).toBeNull();
    expect(normalizeLicense(null)).toBeNull();
  });
  it('cleans HTML and flattens Sefaria text arrays', () => {
    expect(cleanText(['<b>שבת</b>', ['שלום&nbsp;עולם']])).toBe('שבת\nשלום עולם');
  });
  it('accepts only complete Sefaria provenance with an explicit reusable license', () => {
    const valid = {
      source_url: 'https://www.sefaria.org/Genesis_1.1',
      source_meta: {
        provider: 'Sefaria',
        source_url: 'https://www.sefaria.org/Genesis_1.1',
        sefaria_version_title: 'Tanach with Text Only',
        sefaria_license: 'CC-BY 4.0',
      },
    };
    expect(validProvenance(valid)).toBe(true);
    expect(validProvenance({ ...valid, source_url: 'https://example.com/text' })).toBe(false);
    expect(validProvenance({ ...valid, source_meta: { ...valid.source_meta, sefaria_license: 'CC-BY-NC 4.0' } })).toBe(false);
    expect(validProvenance({ ...valid, source_meta: { ...valid.source_meta, source_url: 'https://www.sefaria.org/other' } })).toBe(false);
    expect(validProvenance({ ...valid, source_meta: { ...valid.source_meta, sefaria_version_title: '' } })).toBe(false);
  });
  it('blocks promotion when staged source text no longer matches its SHA-256 digest', () => {
    const row = {
      canonical_ref: 'Genesis 1:1',
      book: 'Genesis',
      corpus: 'torah',
      tradition: 'general',
      ruling_kind: 'commentary',
      he_text: 'בְּרֵאשִׁית בָּרָא',
      en_text: null,
      ka_text: null,
      source_url: 'https://www.sefaria.org/Genesis_1.1',
      source_meta: {
        provider: 'Sefaria',
        source_url: 'https://www.sefaria.org/Genesis_1.1',
        sefaria_version_title: 'Tanach with Text Only',
        sefaria_license: 'CC-BY 4.0',
      },
      embedding: Array(768).fill(0.01),
      embedding_dim: 768,
      embedding_model: 'models/gemini-embedding-001',
    };
    const staged = { ...row, content_sha256: sourceHash(row) };
    expect(validPromotionRow(staged)).toBe(true);
    expect(validPromotionRow({ ...staged, he_text: 'სხვა ტექსტი' })).toBe(false);
    expect(validPromotionRow({ ...staged, en_text: 'In the beginning' })).toBe(false);
    expect(validPromotionRow({ ...staged, ka_text: 'დასაწყისში' })).toBe(false);
    expect(validPromotionRow({ ...staged, content_sha256: '0'.repeat(64) })).toBe(false);
    expect(validPromotionRow({ ...staged, embedding_model: 'different-model' })).toBe(false);
  });
  it('requires finite, non-zero 768-dimensional vectors', () => {
    expect(validEmbedding(Array(768).fill(0.1))).toBe(true);
    expect(validEmbedding(JSON.stringify(Array(768).fill(0.1)))).toBe(true);
    expect(validEmbedding(Array(767).fill(0.1))).toBe(false);
    expect(validEmbedding(Array(768).fill(0))).toBe(false);
    const bad = Array(768).fill(0.1); bad[4] = Number.NaN;
    expect(validEmbedding(bad)).toBe(false);
  });
  it('hashes source content deterministically', () => {
    const row = { canonical_ref: 'Genesis 1:1', he_text: 'בראשית', tradition: 'general', ruling_kind: 'commentary' };
    expect(sourceHash(row)).toBe(sourceHash({ ...row }));
    expect(sourceHash(row)).not.toBe(sourceHash({ ...row, he_text: 'בראשית ברא' }));
    expect(sourceHash(row)).not.toBe(sourceHash({ ...row, source_meta: { sefaria_version_title: 'Different edition' } }));
  });
});
