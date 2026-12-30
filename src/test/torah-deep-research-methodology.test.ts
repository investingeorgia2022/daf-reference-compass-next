import { describe, expect, it } from 'vitest';
import { getTorahAiStrings } from '../features/torahAi/torahAiI18n';
import { buildTorahRabbiSystemPrompt } from '../server/torahAiStream';
import { computeAuthorityRank } from '../server/torahRetrieval';
import { planTorahResearchStrategy } from '../server/torahQueryPlanner';
import { validateAndBuildTorahAnswer, TORAH_META_DELIMITER, TORAH_META_END_DELIMITER } from '../server/torahCitationValidator';
import { classifyHalachicCase, resolveEvidenceStatus, runClaimLevelValidation } from '../server/torahEvidenceEngine';

describe('Evidence status requires explicit verification provenance', () => {
  it('treats missing or unknown verification levels as unverified', () => {
    expect(resolveEvidenceStatus({ retrievalOrigin: 'sefaria' })).toBe('UNVERIFIED_REFERENCE');
    expect(resolveEvidenceStatus({ retrievalOrigin: 'pgvector', verificationLevel: 'unknown' })).toBe('UNVERIFIED_REFERENCE');
  });

  it('only promotes explicitly verified primary or editorial text', () => {
    expect(resolveEvidenceStatus({ retrievalOrigin: 'sefaria', verificationLevel: 'verified_primary_text' })).toBe('VERIFIED_PRIMARY');
    expect(resolveEvidenceStatus({ retrievalOrigin: 'sefaria', verificationLevel: 'verified_editorial_summary' })).toBe('VERIFIED_EDITORIAL_SUMMARY');
  });
});

describe('Missing citation verification metadata fails closed', () => {
  const source = {
    sourceId: 'S1',
    corpus: 'talmud',
    canonicalRef: 'Shabbat 123a',
    book: 'Shabbat',
    tradition: 'all',
    rulingKind: 'din',
    heText: 'טקסט מקור לדוגמה',
    sourceUrl: 'https://www.sefaria.org/Shabbat.123a',
    retrievalOrigin: 'sefaria',
    score: 0.9,
  } as never;

  it('does not infer verified primary text when a structured citation omits verificationLevel', () => {
    const answer = validateAndBuildTorahAnswer({
      rawOutput: `პასუხი.\n${TORAH_META_DELIMITER}${JSON.stringify({ citations: [{ sourceId: 'S1' }] })}${TORAH_META_END_DELIMITER}`,
      retrievedSources: [source],
      lang: 'ka',
      provider: 'gemini',
      model: 'test',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(answer.citations).toHaveLength(1);
    expect(answer.citations[0]?.verificationLevel).toBe('unverified_reference');
    expect(answer.citations[0]?.verified).toBe(false);
    expect(answer.citations[0]?.heText).toBeUndefined();
  });

  it('does not infer verified primary text when an inline citation omits verificationLevel', () => {
    const answer = validateAndBuildTorahAnswer({
      rawOutput: 'პასუხი [S1]',
      retrievedSources: [source],
      lang: 'ka',
      provider: 'gemini',
      model: 'test',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(answer.citations).toHaveLength(1);
    expect(answer.citations[0]?.verificationLevel).toBe('unverified_reference');
    expect(answer.citations[0]?.verified).toBe(false);
    expect(answer.citations[0]?.heText).toBeUndefined();
  });
});

describe('Deep Torah research methodology', () => {
  it('adds Talmudic reconstruction, Geonim, logical analysis, and Georgian editorial standards', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      mode: 'deep_study',
      question: 'გააკეთე ღრმა კვლევა מוקצה-ს შესახებ',
      retrievedSources: [],
    });

    expect(prompt).toContain('ACTIVE DEEP HALACHIC RESEARCH METHODOLOGY');
    expect(prompt).toContain('Geonim');
    expect(prompt).toContain('TALMUDIC SUGYA RECONSTRUCTION');
    expect(prompt).toContain('sevara');
    expect(prompt).toContain('nafka mina');
    expect(prompt).toContain('GEORGIAN SCHOLARLY LANGUAGE STANDARD');
    expect(prompt).toContain('RESEARCH COMPLETENESS');
    expect(prompt).toContain('FINAL ANSWER STRUCTURE');
    expect(prompt).toContain('attribute the base text to the Mechaber and the gloss to the Rema');
    expect(prompt).toContain('Do not relabel a specific concern about squeezing or laundering as muktzeh');
    expect(prompt).toContain('DERIVE THE SOURCE PATH FROM THE QUESTION');
    expect(prompt).toContain('FOLLOW SEARCH LEADS TO FULL TEXT');
    expect(prompt).toContain('TEST EACH CLAIM AGAINST ITS SOURCE');
  });

  it('activates deep methodology for practical halacha in ordinary Q&A mode', () => {
    const prompt = buildTorahRabbiSystemPrompt({
      lang: 'ka',
      scope: 'halacha',
      mode: 'qa',
      question: 'სჭირდება თუ არა ამ მინის ბოთლს ტבילა?',
      retrievedSources: [],
    });
    expect(prompt).toContain('ACTIVE DEEP HALACHIC RESEARCH METHODOLOGY');
    expect(prompt).toContain('GEORGIAN SCHOLARLY LANGUAGE STANDARD');
  });

  it('ranks Geonic sources between Talmud and early Rishonim-era codifiers', () => {
    expect(computeAuthorityRank('Berakhot 2a')).toBe(30);
    expect(computeAuthorityRank('Teshuvot HaGeonim')).toBe(35);
    expect(computeAuthorityRank('Mishneh Torah, Shabbat')).toBe(40);
  });

  it('uses topic-agnostic material-fact checks for every practical halachic case', () => {
    const questions = [
      'ტანსაცმელი, რომელიც ჩავარდა წყალში და დასველდა, შაბათს მისი გადატანა შეიძლება თუ არა?',
      'შეიძლება თუ არა ქათმის რძესთან ერთად მომზადება?',
      'როდის შეიძლება საღამოს ლოცვის წაკითხვა?',
      'რა წესია მეზუზის კარის ჩარჩოზე დამაგრებისას?',
    ];
    for (const question of questions) {
      const plan = planTorahResearchStrategy({ question, scope: 'halacha', mode: 'qa' });
      expect(plan.archetype).toBe('practical_halacha');
      expect(plan.suggestedMissingFactChecks).toContain('the exact action, intention, and stage of the action (before, during, or after the event)');
      expect(plan.suggestedMissingFactChecks).toContain('which factual details would materially change the outcome, and which details are immaterial');
      expect(plan.suggestedMissingFactChecks).not.toContain('whether the person is particular about the water remaining in the garment (makpid al meimav)');
    }
    const yomTovPlan = planTorahResearchStrategy({
      question: 'May I carry this item on Yom Tov?',
      scope: 'halacha',
      mode: 'qa',
    });
    expect(yomTovPlan.suggestedMissingFactChecks).toContain('the precise melacha or rabbinic concern implicated, and whether the case is direct, indirect, or an established exception');
    expect(computeAuthorityRank('Peninei Halakhah, Shabbat 13:3:6')).toBe(75);
  });

  it('blocks unsupported practical outcomes across all halachic domains, not only tevilat keilim', () => {
    const caseClassification = classifyHalachicCase({
      question: 'ტანსაცმელი, რომელიც წყალში დასველდა, შაბათს მისი გადატანა შეიძლება?',
      lang: 'ka',
    });
    expect(caseClassification.domain).toBe('general_halacha');

    const result = runClaimLevelValidation({
      prose: 'ამ ნივთის გადატანა ნებადართულია.',
      citations: [{
        sourceId: 'S1',
        index: 1,
        canonicalRef: 'Shabbat 123a',
        book: 'Shabbat',
        corpus: 'talmud',
        tradition: 'all',
        rulingKind: 'din',
        quoteType: 'paraphrase',
        verified: true,
        retrievalOrigin: 'sefaria',
        verificationLevel: 'verified_primary_text',
        directCaseMatch: false,
        conclusionVerified: false,
        isAnalogyExtension: false,
        sourceUrl: 'https://www.sefaria.org/Shabbat.123a',
        heText: 'טקסט מקור לדוגמה',
      } as never],
      retrievedSources: [],
      caseClassification,
      requestedOutcome: 'exempt',
      lang: 'ka',
    });

    expect(result.practicalOutcome).toBe('unresolved');
    expect(result.forcedUnresolved).toBe(true);
    expect(result.unresolvedReason).toContain('პირდაპირი და გადამოწმებული პირველწყარო');
    expect(result.claimValidations[0]?.attributionVerified).toBe(false);
    expect(result.prose).toContain(result.unresolvedReason);
  });

  it('downgrades a claim when verification metadata is missing, even if the citation says verified', () => {
    const caseClassification = classifyHalachicCase({
      question: 'May I carry a wet garment on Shabbat?',
      lang: 'en',
    });
    const result = runClaimLevelValidation({
      prose: 'The garment may be carried.',
      citations: [{
        sourceId: 'S1',
        index: 1,
        canonicalRef: 'Shabbat 123a',
        book: 'Shabbat',
        corpus: 'talmud',
        tradition: 'all',
        rulingKind: 'din',
        quoteType: 'paraphrase',
        verified: true,
        retrievalOrigin: 'sefaria',
        sourceUrl: 'https://www.sefaria.org/Shabbat.123a',
        heText: 'טקסט מקור לדוגמה',
      } as never],
      retrievedSources: [],
      caseClassification,
      requestedOutcome: 'exempt',
      lang: 'en',
    });

    expect(result.practicalOutcome).toBe('unresolved');
    expect(result.forcedUnresolved).toBe(true);
    expect(result.claimValidations[0]?.verificationLevel).toBe('unverified_reference');
    expect(result.claimValidations[0]?.evidenceStatus).toBe('UNVERIFIED_REFERENCE');
    expect(result.claimValidations[0]?.originalTextAvailable).toBe(false);
    expect(result.claimValidations[0]?.action).toBe('downgraded_unverified');
  });

  it('does not treat a verified-primary label as sufficient when the original Hebrew text is absent', () => {
    const caseClassification = classifyHalachicCase({
      question: 'May I carry this item on Shabbat?',
      lang: 'en',
    });
    const result = runClaimLevelValidation({
      prose: 'The item may be carried.',
      citations: [{
        sourceId: 'S1',
        index: 1,
        canonicalRef: 'Shabbat 123a',
        book: 'Shabbat',
        corpus: 'talmud',
        tradition: 'all',
        rulingKind: 'din',
        quoteType: 'paraphrase',
        verified: true,
        retrievalOrigin: 'sefaria',
        verificationLevel: 'verified_primary_text',
        sourceUrl: 'https://www.sefaria.org/Shabbat.123a',
      } as never],
      retrievedSources: [],
      caseClassification,
      requestedOutcome: 'exempt',
      lang: 'en',
    });

    expect(result.practicalOutcome).toBe('unresolved');
    expect(result.forcedUnresolved).toBe(true);
    expect(result.claimValidations[0]?.verificationLevel).toBe('unverified_reference');
    expect(result.claimValidations[0]?.evidenceStatus).toBe('UNVERIFIED_REFERENCE');
    expect(result.claimValidations[0]?.originalTextAvailable).toBe(false);
    expect(result.claimValidations[0]?.action).toBe('downgraded_unverified');
  });

  it('does not treat a direct case match as proof that the source supports the proposed outcome', () => {
    const caseClassification = classifyHalachicCase({
      question: 'May I carry this item on Shabbat?',
      lang: 'en',
    });
    const result = runClaimLevelValidation({
      prose: 'The item is permitted to carry.',
      citations: [{
        sourceId: 'S1',
        index: 1,
        canonicalRef: 'Shabbat 123a',
        book: 'Shabbat',
        corpus: 'talmud',
        tradition: 'all',
        rulingKind: 'din',
        quoteType: 'paraphrase',
        verified: true,
        retrievalOrigin: 'sefaria',
        verificationLevel: 'verified_primary_text',
        directCaseMatch: true,
        conclusionVerified: false,
        isAnalogyExtension: false,
        sourceUrl: 'https://www.sefaria.org/Shabbat.123a',
        heText: 'טקסט מקור לדוגמה',
      } as never],
      retrievedSources: [],
      caseClassification,
      requestedOutcome: 'exempt',
      lang: 'en',
    });

    expect(result.practicalOutcome).toBe('unresolved');
    expect(result.forcedUnresolved).toBe(true);
    expect(result.claimValidations[0]?.directCaseMatch).toBe(false);
    expect(result.claimValidations[0]?.conclusionVerified).toBe(false);
    expect(result.claimValidations[0]?.supportsPracticalOutcome).toBe(false);
  });

  it('keeps the topic-neutral unresolved wording free of tevilat-specific terminology', () => {
    const caseClassification = classifyHalachicCase({
      question: 'May I cook chicken together with milk?',
      lang: 'en',
    });
    const result = runClaimLevelValidation({
      prose: 'The combination is permitted.',
      citations: [{
        sourceId: 'S1',
        index: 1,
        canonicalRef: 'Chullin 104b',
        book: 'Chullin',
        corpus: 'talmud',
        tradition: 'all',
        rulingKind: 'din',
        quoteType: 'paraphrase',
        verified: true,
        retrievalOrigin: 'sefaria',
        verificationLevel: 'verified_primary_text',
        directCaseMatch: false,
        conclusionVerified: false,
        isAnalogyExtension: false,
        sourceUrl: 'https://www.sefaria.org/Chullin.104b',
        heText: 'טקסט מקור לדוגמה',
      } as never],
      retrievedSources: [],
      caseClassification,
      requestedOutcome: 'exempt',
      lang: 'en',
    });

    expect(result.practicalOutcome).toBe('unresolved');
    expect(result.unresolvedReason).toContain('No verified direct primary source');
    expect(result.unresolvedReason).not.toMatch(/immersion|blessing/i);
  });

  it('exposes Geonim and Kabbalah as distinct source layers in all supported locales', () => {
    expect(getTorahAiStrings('ka').deepStudyLayerLabels.geonim).toBe('გეონიმები');
    expect(getTorahAiStrings('ka').deepStudyLayerLabels.kabbalah).toBe('კაბალისტური წყაროები');
    expect(getTorahAiStrings('he').deepStudyLayerLabels.geonim).toBe('גאונים');
    expect(getTorahAiStrings('en').deepStudyLayerLabels.kabbalah).toBe('Kabbalistic sources');
  });
  it('strips unsupported definitive practical claims from prose in Georgian, Hebrew, and English across halachic topics', () => {
    const cases = [
      { lang: 'ka' as const, question: 'შაბათს სველი ტანსაცმლის გადატანა შეიძლება?', prose: 'ტანსაცმლის გადატანა ნებადართულია.' },
      { lang: 'he' as const, question: 'האם מותר להעביר בגד רטוב בשבת?', prose: 'מותר להעביר את הבגד.' },
      { lang: 'en' as const, question: 'May I carry a wet garment on Shabbat?', prose: 'The garment may be carried.' },
    ];

    for (const item of cases) {
      const result = runClaimLevelValidation({
        prose: item.prose,
        citations: [],
        retrievedSources: [],
        caseClassification: classifyHalachicCase({ question: item.question, lang: item.lang }),
        lang: item.lang,
      });

      expect(result.practicalOutcome).toBe('unresolved');
      expect(result.forcedUnresolved).toBe(true);
      expect(result.prose).not.toContain(item.prose);
      expect(result.prose).toContain(result.unresolvedReason);
      expect(result.claimValidations.some((claim) => claim.action === 'stripped_unsupported')).toBe(true);
    }
  });

  it('does not mistake Georgian, Hebrew, or English questions for definitive practical rulings', () => {
    const cases = [
      { lang: 'ka' as const, question: 'შაბათს სველი ტანსაცმლის გადატანა შეიძლება?', prose: 'შეიძლება ტანსაცმლის გადატანა?' },
      { lang: 'he' as const, question: 'האם מותר להעביר בגד רטוב בשבת?', prose: 'האם מותר להעביר את הבגד?' },
      { lang: 'en' as const, question: 'May I carry a wet garment on Shabbat?', prose: 'Is carrying the wet garment permitted in this case?' },
    ];

    for (const item of cases) {
      const result = runClaimLevelValidation({
        prose: item.prose,
        citations: [],
        retrievedSources: [],
        caseClassification: classifyHalachicCase({ question: item.question, lang: item.lang }),
        lang: item.lang,
      });

      expect(result.forcedUnresolved).toBe(false);
      expect(result.prose).toContain(item.prose);
    }
  });

});
