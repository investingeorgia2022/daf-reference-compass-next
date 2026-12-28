import { describe, expect, it } from 'vitest';
import { canonicalSefariaPath, cleanText, selectHebrewVersion, expectedSeedTradition, sourceHash, validEmbedding, validProvenance, validPromotionRow, validSeed, normalizeLicense } from '../../scripts/ingest-sefaria-corpus.mjs';
import corpusSeeds from '../../scripts/torah-corpus-seed.json';

describe('Stage 12.1 corpus ingestion safety', () => {
  it('validates every checked-in corpus seed before any network request', () => {
    expect(Array.isArray(corpusSeeds)).toBe(true);
    expect(corpusSeeds.length).toBeGreaterThan(0);
    expect(corpusSeeds.every(validSeed)).toBe(true);
  });
  it('keeps the Mechaber base text general and preserves author-specific tradition attribution', () => {
    const shulchanArukh = { canonical_ref: 'Shulchan Arukh, Orach Chayim 263:1', he_ref: 'שולחן ערוך', book: 'Shulchan Arukh', index_title: 'Shulchan Arukh, Orach Chayim', corpus: 'halacha', tradition: 'general', ruling_kind: 'din' };
    const mishnahBerurah = { canonical_ref: 'Mishnah Berurah 263:1', he_ref: 'משנה ברורה', book: 'Mishnah Berurah', index_title: 'Mishnah Berurah', author: 'Rabbi Yisrael Meir Kagan', corpus: 'acharonim', tradition: 'ashkenazi', ruling_kind: 'commentary' };
    const yalkutYosef = { canonical_ref: 'Yalkut Yosef, Orach Chayim 263:1', he_ref: 'ילקוט יוסף', book: 'Yalkut Yosef', index_title: 'Yalkut Yosef', corpus: 'halacha', tradition: 'sephardic', ruling_kind: 'din' };
    expect(expectedSeedTradition(shulchanArukh)).toBe('general');
    expect(validSeed(shulchanArukh)).toBe(true);
    expect(validSeed({ ...shulchanArukh, tradition: 'sephardic' })).toBe(false);
    expect(expectedSeedTradition(mishnahBerurah)).toBe('ashkenazi');
    expect(validSeed(mishnahBerurah)).toBe(true);
    expect(expectedSeedTradition(yalkutYosef)).toBe('sephardic');
    expect(validSeed(yalkutYosef)).toBe(true);
    expect(validSeed({ ...mishnahBerurah, tradition: 'general' })).toBe(false);
  });
  it('allows disputed rulings through the same promotion gate as retrieval normalization', () => {
    const row = {
      canonical_ref: 'Responsa Example 1:1', book: 'Responsa Example', corpus: 'acharonim', tradition: 'general', ruling_kind: 'disputed',
      he_text: 'מחלוקת', source_url: 'https://www.sefaria.org/Responsa_Example.1.1',
      source_meta: { provider: 'Sefaria', source_url: 'https://www.sefaria.org/Responsa_Example.1.1', sefaria_version_title: 'Edition', sefaria_license: 'CC-BY 4.0', original_license: 'CC-BY 4.0', language: 'he', retrieved_at: '2026-12-28T00:00:00.000Z' },
      embedding: Array(768).fill(0.01), embedding_dim: 768, embedding_model: 'models/gemini-embedding-001',
    };
    expect(validPromotionRow({ ...row, content_sha256: sourceHash(row) })).toBe(true);
  });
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
  it('preserves complete source text instead of silently truncating long sections', () => {
    const longText = 'א'.repeat(3000);
    expect(cleanText(longText)).toBe(longText);
    expect(cleanText(longText)).toHaveLength(3000);
  });
  it('accepts only complete Sefaria provenance with an explicit reusable license', () => {
    const valid = {
      canonical_ref: 'Genesis 1:1',
      source_url: 'https://www.sefaria.org/Genesis.1.1',
      source_meta: {
        provider: 'Sefaria',
        source_url: 'https://www.sefaria.org/Genesis.1.1',
        sefaria_version_title: 'Tanach with Text Only',
        sefaria_license: 'CC-BY',
        original_license: 'CC-BY 4.0',
        version_source: 'Sefaria',
        language: 'he',
        retrieved_at: '2026-12-28T00:00:00.000Z',
      },
    };
    expect(validProvenance(valid)).toBe(true);
    expect(validProvenance({ ...valid, source_url: 'https://example.com/text' })).toBe(false);
    expect(validProvenance({ ...valid, source_meta: { ...valid.source_meta, sefaria_license: 'CC-BY-NC 4.0' } })).toBe(false);
    expect(validProvenance({ ...valid, source_meta: { ...valid.source_meta, source_url: 'https://www.sefaria.org/other' } })).toBe(false);
    expect(validProvenance({ ...valid, source_meta: { ...valid.source_meta, sefaria_version_title: '' } })).toBe(false);
    expect(validProvenance({ ...valid, canonical_ref: 'Exodus 1:1' })).toBe(false);
    expect(validProvenance({ ...valid, source_url: 'https://www.sefaria.org:444/Genesis.1.1', source_meta: { ...valid.source_meta, source_url: 'https://www.sefaria.org:444/Genesis.1.1' } })).toBe(false);
    expect(validProvenance({ ...valid, source_url: 'https://www.sefaria.org/Genesis.1.1?redirect=1', source_meta: { ...valid.source_meta, source_url: 'https://www.sefaria.org/Genesis.1.1?redirect=1' } })).toBe(false);
  });
  it('builds Sefaria section paths with a dot between title and section', () => {
    expect(canonicalSefariaPath('Genesis 1:1')).toBe('/Genesis.1.1');
    expect(canonicalSefariaPath('Shulchan Arukh, Orach Chayim 263:1')).toBe('/Shulchan_Arukh,_Orach_Chayim.263.1');
    expect(canonicalSefariaPath('Mishnah Berurah 263:1')).toBe('/Mishnah_Berurah.263.1');
    expect(canonicalSefariaPath('Genesis 1:1-2')).toBe('/Genesis.1.1-2');
    expect(canonicalSefariaPath('Shabbat 32a:1-2')).toBe('/Shabbat.32a.1-2');
    expect(canonicalSefariaPath('Genesis 1:1-2:3')).toBe('/Genesis.1.1-2.3');
  });
  it('selects only the exact requested Hebrew edition from the v3 response', () => {
    const versions = [
      { language: 'en', versionTitle: 'English translation', text: ['In the beginning'] },
      { language: 'he', versionTitle: 'Different Hebrew edition', text: ['בראשית'] },
      { languageFamilyName: 'Hebrew', versionTitle: 'Requested Hebrew edition', text: ['בְּרֵאשִׁית'] },
    ];
    expect(selectHebrewVersion(versions, 'Requested Hebrew edition')?.text).toEqual(['בְּרֵאשִׁית']);
    expect(selectHebrewVersion(versions, 'Missing edition')).toBeNull();
    expect(selectHebrewVersion([{ language: 'en', versionTitle: 'Requested Hebrew edition' }], 'Requested Hebrew edition')).toBeNull();
  });
  it('accepts encoded comma characters only when the decoded Sefaria path matches the canonical ref', () => {
    const canonical = 'Shulchan Arukh, Orach Chayim 263:1';
    const encodedUrl = 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.263.1';
    const valid = {
      canonical_ref: canonical,
      source_url: encodedUrl,
      source_meta: {
        provider: 'Sefaria',
        source_url: encodedUrl,
        sefaria_version_title: 'Shulchan Arukh edition',
        sefaria_license: 'CC-BY 4.0',
      },
    };
    expect(validProvenance(valid)).toBe(true);
    expect(validProvenance({
      ...valid,
      source_url: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.263.2',
      source_meta: {
        ...valid.source_meta,
        source_url: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.263.2',
      },
    })).toBe(false);
  });
  it('blocks promotion when staged source text no longer matches its SHA-256 digest', () => {
    const row = {
      canonical_ref: 'Genesis 1:1',
      he_ref: 'בראשית',
      chapter: '1',
      daf: null,
      siman: null,
      seif: null,
      book: 'Genesis',
      corpus: 'torah',
      tradition: 'general',
      ruling_kind: 'commentary',
      he_text: 'בְּרֵאשִׁית בָּרָא',
      en_text: null,
      ka_text: null,
      source_url: 'https://www.sefaria.org/Genesis.1.1',
      source_meta: {
        provider: 'Sefaria',
        source_url: 'https://www.sefaria.org/Genesis.1.1',
        sefaria_version_title: 'Tanach with Text Only',
        sefaria_license: 'CC-BY 4.0',
        original_license: 'CC-BY 4.0',
        language: 'he',
        retrieved_at: '2026-12-28T00:00:00.000Z',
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
    expect(validPromotionRow({ ...staged, book: 'Different book' })).toBe(false);
    expect(validPromotionRow({ ...staged, he_ref: 'שמות' })).toBe(false);
    expect(validPromotionRow({ ...staged, chapter: '2' })).toBe(false);
    expect(validPromotionRow({ ...staged, daf: '2a' })).toBe(false);
    expect(validPromotionRow({ ...staged, siman: '2' })).toBe(false);
    expect(validPromotionRow({ ...staged, seif: '2' })).toBe(false);
    expect(validPromotionRow({ ...staged, source_meta: { ...staged.source_meta, original_license: 'CC-BY-NC' } })).toBe(false);
    expect(validPromotionRow({ ...staged, source_meta: { ...staged.source_meta, version_source: 'Other source' } })).toBe(false);
    expect(validPromotionRow({ ...staged, source_meta: { ...staged.source_meta, language: 'en' } })).toBe(false);
    expect(validPromotionRow({ ...staged, source_meta: { ...staged.source_meta, retrieved_at: '2020-01-01T00:00:00.000Z' } })).toBe(false);
    expect(validPromotionRow({ ...staged, corpus: 'acharonim' })).toBe(false);
    expect(validPromotionRow({ ...staged, author: 'Different author' })).toBe(false);
    expect(validPromotionRow({ ...staged, source_url: 'https://www.sefaria.org/Genesis_1.2', source_meta: { ...staged.source_meta, source_url: 'https://www.sefaria.org/Genesis_1.2' } })).toBe(false);
    expect(validPromotionRow({ ...staged, content_sha256: '0'.repeat(64) })).toBe(false);
    expect(validPromotionRow({ ...staged, embedding_model: 'different-model' })).toBe(false);
    const forgedLicense = { ...staged, source_meta: { ...staged.source_meta, original_license: 'CC-BY-NC 4.0' } };
    forgedLicense.content_sha256 = sourceHash(forgedLicense);
    expect(validPromotionRow(forgedLicense)).toBe(false);
    const forgedLanguage = { ...staged, source_meta: { ...staged.source_meta, language: 'en' } };
    forgedLanguage.content_sha256 = sourceHash(forgedLanguage);
    expect(validPromotionRow(forgedLanguage)).toBe(false);
    const invalidTimestamp = { ...staged, source_meta: { ...staged.source_meta, retrieved_at: 'not-a-date' } };
    invalidTimestamp.content_sha256 = sourceHash(invalidTimestamp);
    expect(validPromotionRow(invalidTimestamp)).toBe(false);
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
