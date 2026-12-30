import { describe, expect, it } from 'vitest';
import { getTorahAiStrings } from '../features/torahAi/torahAiI18n';
import { buildTorahRabbiSystemPrompt } from '../server/torahAiStream';
import { computeAuthorityRank } from '../server/torahRetrieval';
import { planTorahResearchStrategy } from '../server/torahQueryPlanner';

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

  it('plans the actual wet-garment Shabbat conditions instead of unrelated cooking questions', () => {
    const plan = planTorahResearchStrategy({
      question: 'ტანსაცმელი, რომელიც ჩავარდა წყალში და დასველდა, შაბათს მისი გადატანა შეიძლება თუ არა?',
      scope: 'halacha',
      mode: 'qa',
    });
    expect(plan.archetype).toBe('practical_halacha');
    expect(plan.suggestedMissingFactChecks.join(' ')).toContain('particular about the water');
    expect(plan.suggestedMissingFactChecks.join(' ')).toContain('soaked through');
    expect(plan.suggestedMissingFactChecks.join(' ')).not.toContain('liquid vs. solid food');
    expect(computeAuthorityRank('Peninei Halakhah, Shabbat 13:3:6')).toBe(75);
  });

  it('exposes Geonim and Kabbalah as distinct source layers in all supported locales', () => {
    expect(getTorahAiStrings('ka').deepStudyLayerLabels.geonim).toBe('გეონიმები');
    expect(getTorahAiStrings('ka').deepStudyLayerLabels.kabbalah).toBe('კაბალისტური წყაროები');
    expect(getTorahAiStrings('he').deepStudyLayerLabels.geonim).toBe('גאונים');
    expect(getTorahAiStrings('en').deepStudyLayerLabels.kabbalah).toBe('Kabbalistic sources');
  });
});
