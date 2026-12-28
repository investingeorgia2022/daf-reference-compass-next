import { describe, expect, it } from 'vitest';
import { isProseRefGrounded } from '../server/torahCitationValidator';
import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';

function mishnahBerurahSource(): RetrievedTorahSource {
  return {
    sourceId: 'S1',
    canonicalRef: 'Mishnah Berurah 263:6',
    heRef: 'משנה ברורה רס״ג ו׳',
    book: 'Mishnah Berurah',
    siman: '263',
    seif: '6',
    heText: 'טקסט המקור',
    enText: 'Source passage',
    kaText: 'წყაროს ტექსტი',
  } as RetrievedTorahSource;
}

describe('Mishnah Berurah prose reference grounding', () => {
  it('accepts the exact retrieved subsection', () => {
    expect(isProseRefGrounded('Mishnah Berurah 263:6', [mishnahBerurahSource()])).toBe(true);
  });

  it('rejects a different subsection in the same siman', () => {
    expect(isProseRefGrounded('Mishnah Berurah 263:40', [mishnahBerurahSource()])).toBe(false);
  });

  it('allows a siman-only reference when a source from that siman was retrieved', () => {
    expect(isProseRefGrounded('Mishnah Berurah 263', [mishnahBerurahSource()])).toBe(true);
  });

  it('rejects a reference to a different siman', () => {
    expect(isProseRefGrounded('Mishnah Berurah 264:6', [mishnahBerurahSource()])).toBe(false);
  });
});
