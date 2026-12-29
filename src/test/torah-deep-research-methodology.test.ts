import { describe, expect, it } from 'vitest';
import { getTorahAiStrings } from '../features/torahAi/torahAiI18n';
import { buildTorahRabbiSystemPrompt } from '../server/torahAiStream';
import { computeAuthorityRank } from '../server/torahRetrieval';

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

  it('exposes Geonim and Kabbalah as distinct source layers in all supported locales', () => {
    expect(getTorahAiStrings('ka').deepStudyLayerLabels.geonim).toBe('გეონიმები');
    expect(getTorahAiStrings('ka').deepStudyLayerLabels.kabbalah).toBe('კაბალისტური წყაროები');
    expect(getTorahAiStrings('he').deepStudyLayerLabels.geonim).toBe('גאונים');
    expect(getTorahAiStrings('en').deepStudyLayerLabels.kabbalah).toBe('Kabbalistic sources');
  });
});
