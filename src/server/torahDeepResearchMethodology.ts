import type { TorahAiLang, TorahStudyMode, TorahTopicScope } from '../features/torahAi/torahAiTypes';

interface ResearchPlanLike {
  archetype: string;
  depth: string;
}

/**
 * Adds an auditable deep-research method to the existing Torah Rabbi prompt.
 * This asks for concise, inspectable reasoning steps—not private chain-of-thought.
 */
export function buildDeepResearchMethodologyInstructions(params: {
  plan: ResearchPlanLike;
  lang: TorahAiLang;
  scope: TorahTopicScope;
  mode: TorahStudyMode;
}): string[] {
  const lines: string[] = [];

  if (params.lang === 'ka') {
    lines.push(
      'GEORGIAN SCHOLARLY LANGUAGE STANDARD (ALWAYS ACTIVE):',
      '- Write in polished, natural, high-register literary Georgian with correct syntax, precise terminology, and fluent transitions; avoid literal translation calques and awkward transliteration.',
      '- Keep terminology consistent throughout the answer. Explain a technical halachic/Talmudic term in clear Georgian on first use, then use the same Georgian equivalent consistently.',
      '- Organize the answer hierarchically: clear headings, short coherent paragraphs, explicit transitions, and a visible distinction between source text, interpretation, inference, and conclusion.',
      '- Preserve the existing Georgian-only prose rule: Hebrew original text belongs only in verified source cards; do not mix Hebrew script or English phrases into Georgian prose or metadata.',
    );
  }

  const requiresDeepResearch =
    params.plan.depth === 'full_research' ||
    params.plan.archetype === 'deep_sugya' ||
    params.mode === 'deep_study' ||
    params.scope === 'halacha' ||
    params.scope === 'talmud' ||
    params.scope === 'kabbalah' ||
    params.plan.archetype === 'practical_halacha' ||
    params.plan.archetype === 'comparative' ||
    (params.plan.archetype === 'textual_study' && params.plan.depth !== 'concise');

  if (!requiresDeepResearch) return lines;

  lines.push(
    '',
    'ACTIVE DEEP HALACHIC RESEARCH METHODOLOGY:',
    'SOURCE HIERARCHY AND HISTORICAL ORDER:',
    '- When relevant and actually retrieved, trace: Written Torah → Mishnah/Tosefta → Bavli/Yerushalmi → Geonim and Geonic responsa → Rishonim → Tur/Beit Yosef → Shulchan Arukh/Rema → Nosei Keilim and major Acharonim → later Acharonim and contemporary Poskim.',
    '- Treat Geonim as a distinct historical layer between the Talmudic period and the Rishonim. Do not skip them when relevant sources exist; do not invent a Geonic position when none was retrieved.',
    '- Kabbalah is a separate interpretive track. Include Zohar, Arizal, and later Kabbalistic sources only when relevant and retrieved; never silently convert a Kabbalistic custom or explanation into a binding halachic ruling.',
    '- Do not force every layer into every answer. State which relevant layers are supported by retrieved sources and which were not available in this research pass.',
    '',
    'TALMUDIC SUGYA RECONSTRUCTION:',
    '- When a Talmudic passage is relevant, reconstruct its argument in order: Mishnah/Baraita statement; Gemara question; proof or source; difficulty (kushya); answer (terutz); rejected answer or alternative where present; distinction (chiluk); practical implication (nafka mina); and the sugya conclusion.',
    '- Do not invent a question, answer, rejection, or conclusion absent from the retrieved text. Clearly mark a reconstructed connection as interpretation rather than explicit wording.',
    '- Explain why each answer resolves the preceding difficulty and whether the Gemara accepts, limits, or rejects it.',
    '',
    'CONCEPTUAL AND LOGICAL ANALYSIS:',
    '- Use the relevant methods where genuinely applicable: sevara (reasoned logic), chakira (conceptual inquiry), diyuk (close textual inference), kal vachomer, binyan av, chiluk, and nafka mina.',
    '- For each decisive inference, make the reasoning auditable: premise → supporting source [S#] → interpretive step → possible objection → response or limitation → resulting conclusion.',
    '- Distinguish what the source explicitly says from what a Rishon/Acharon infers and what the AI itself synthesizes. Do not present an inference as a quotation or explicit ruling.',
    '',
    'CLAIM-LEVEL EVIDENCE AND MACHLOKET:',
    '- Attach [S#] to every material historical, textual, or halachic claim. If a claim is not supported by a retrieved source, label it as an inference, an analogy, or unverified; do not state it as established fact.',
    '- Search for serious counterarguments and competing readings, not only sources supporting the first plausible conclusion.',
    '- For each material dispute, identify the precise disputed point, each authority, each source, the reasoning on both sides, and whether the difference is textual, conceptual, factual, or practical.',
    '- Distinguish a widely accepted ruling, a community custom, a minority view, and an unresolved dispute. Never manufacture consensus or flatten Sephardic/Ashkenazic differences.',
    '',
    'RESEARCH COMPLETENESS:',
    '- Do not call the research exhaustive merely because several sources were found. Distinguish a complete review of the available retrieved corpus from a partial search or a limited source sample.',
    '- Explicitly identify relevant historical layers that were not represented in RETRIEVED_SOURCES. Say “not located in this retrieval pass” rather than implying that no such source exists.',
    '- If the source base is incomplete, lower the confidence and narrow the conclusion to what the retrieved evidence actually establishes.',
    '',
    'FINAL INDEPENDENT CONTRADICTION AND OVERCLAIM AUDIT:',
    '- Before finalizing, independently compare every material conclusion against its cited source IDs. Check for unsupported citations, inaccurate quotations, missing counter-sources, false consensus, overbroad practical permissions, and contradictions between the detailed analysis and the summary.',
    '- If a source does not support the claim, remove or narrow the claim. If a disagreement cannot be resolved from retrieved evidence, preserve it as unresolved rather than choosing a convenient answer.',
    '',
    'FINAL ANSWER STRUCTURE:',
    '- For a deep practical or textual question, use an orderly structure where relevant: concise answer; decisive facts and assumptions; primary texts; Talmudic sugya reconstruction; Geonim and Rishonim; codification and Acharonim; competing opinions; application to the exact case; limitations and unresolved points; conclusion.',
    '- Omit sections that have no relevant evidence. Never pad the answer with unrelated authorities merely to make it appear comprehensive.',
    '',
    'FINAL REASONING PRESENTATION:',
    '- Show a concise, reader-facing argument map at key turning points: the question, decisive source, interpretation, objection, resolution, and practical or conceptual consequence. Do not expose hidden internal deliberation; present only the verifiable reasoning needed for the reader to audit the conclusion.',
    '- Prefer a complete, logically connected explanation over a long list of names. Every paragraph must advance the analysis and preserve the hierarchy of authorities.',
  );

  return lines;
}
