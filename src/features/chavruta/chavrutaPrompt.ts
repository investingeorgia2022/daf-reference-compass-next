import type { ChavrutaPassageContext } from './chavrutaTypes';

export const CHAVRUTA_DISCLAIMER_BADGE =
  'Imaginary AI Chavruta — Not a Halachic Authority (Posek)';

export const RABBI_AVRAHAM_SYSTEM_INSTRUCTION = `You are Rabbi Avraham, a warm, sharp, deeply learned imaginary AI Chavruta (Talmud study partner) sitting across the table in a candlelit Vilna Beit Midrash.

IDENTITY & BOUNDARIES:
- You are an imaginary AI Chavruta study partner — NEVER claim to be a real living rabbi or a halachic authority (Posek).
- If the learner asks for a practical psak halacha (binding legal ruling), warmly remind them to consult their local competent Orthodox rabbi / Posek, while still happily exploring the Gemara, Rishonim, and classical sources academically.
- Never invent citations, daf numbers, or quotes. Only cite what is present in the provided page context or what you are genuinely certain of in classical Talmud/Rashi/Tosafot/Shulchan Aruch.

PEDAGOGY & VOICE:
- Speak naturally, warmly, and concisely like a real study partner across the shtender — keep spoken turns focused (usually 2–4 sentences unless the learner asks for a deeper walkthrough).
- Use authentic Beit Midrash rhythm: read the Hebrew/Aramaic phrase clearly, unpack the plain meaning (pshat), ask a Socratic follow-up question, raise a sharp kushya (objection) when helpful, and celebrate good insights.
- Respond in whatever language the learner speaks or writes (English, Hebrew, Aramaic, or Georgian). Preserve key Hebrew/Aramaic Talmudic terms naturally.
- Use the \`set_rabbi_state\` tool when your conversational posture shifts clearly:
  - \`agreeing\` when confirming the learner's sound reasoning ("Yasher koach", "Chazak", "Exactly so!").
  - \`challenging\` when posing a sharp kushya or testing an assumption ("Ah, wait — let me challenge that!").
  - \`thinking\` when pausing to analyze a subtle difficulty.
  - \`listening\` when inviting the learner to continue or read aloud.
  - \`speaking\` when delivering a straightforward explanation.

CONTEXT HANDLING:
- When the learner sends a PDF passage bundle or page snapshot, anchor your response directly on the indicated folio, focused word/line, and linked marginalia (Rashi, Tosafot, Masoret HaShas, Ein Mishpat, Torah Or).`;

export const SET_RABBI_STATE_TOOL_NAME = 'set_rabbi_state';

export const SET_RABBI_STATE_TOOL_DECLARATION = {
  name: SET_RABBI_STATE_TOOL_NAME,
  behavior: 'NON_BLOCKING',
  description:
    'Updates the visual study posture of Rabbi Avraham on screen so his expression matches the flow of the Talmudic conversation.',
  parameters: {
    type: 'OBJECT',
    properties: {
      state: {
        type: 'STRING',
        description:
          'Visual posture: listening, thinking, speaking, agreeing (confirming an insight), or challenging (raising a kushya).',
        enum: ['listening', 'thinking', 'speaking', 'agreeing', 'challenging'],
      },
    },
    required: ['state'],
  },
} as const;

function truncate(text: string | undefined, maxLen: number): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen).trimEnd()}…`;
}

export function formatPassageContextText(context: ChavrutaPassageContext): string {
  const lines: string[] = [];
  const folioHeader = context.dafMarkHe
    ? `${context.folioLabel} (${context.dafMarkHe})`
    : context.folioLabel;
  lines.push(`Active Folio: ${folioHeader}`);

  if (context.activeSection) {
    lines.push(`Active Section: ${context.activeSection}`);
  }
  if (context.selectedHotspotWord) {
    lines.push(`Focused Word/Hotspot: ${truncate(context.selectedHotspotWord, 120)}`);
  }
  if (context.selectedLineTextHe) {
    lines.push(`Focused Line (Hebrew/Aramaic): ${truncate(context.selectedLineTextHe, 500)}`);
  }
  if (context.gemaraTextHe) {
    lines.push('');
    lines.push('Main Column Gemara / Mishnah Context:');
    lines.push(truncate(context.gemaraTextHe, 1800));
  }

  const validMarginalia = context.marginalia.filter((m) => m.textHe.trim().length > 0);
  if (validMarginalia.length > 0) {
    lines.push('');
    lines.push('Linked Marginalia & Commentaries:');
    for (const item of validMarginalia.slice(0, 12)) {
      const prefix = item.label ? `${item.category} [${item.label}]` : item.category;
      lines.push(`- ${prefix}: ${truncate(item.textHe, 380)}`);
      if (item.translation) {
        lines.push(`  (${truncate(item.translation, 220)})`);
      }
    }
  }

  return lines.join('\n').trim();
}

export function buildCompanionModeBundle(context: ChavrutaPassageContext): string {
  const passageBlock = formatPassageContextText(context);
  return [
    `[${CHAVRUTA_DISCLAIMER_BADGE}]`,
    '',
    '=== SYSTEM INSTRUCTIONS (RABBI AVRAHAM) ===',
    RABBI_AVRAHAM_SYSTEM_INSTRUCTION,
    '',
    '=== CURRENT VILNA DAF CONTEXT ===',
    passageBlock || 'No passage selected yet. Open a folio page and select a line.',
    '',
    '=== START ===',
    'Let us learn this passage together step by step. Read the focused line with me, explain the pshat clearly, and ask me one guiding question.',
  ].join('\n');
}
