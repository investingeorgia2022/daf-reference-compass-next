import { SACRED_REALMS, type SacredRealmId } from '../data/tanakhAndHalakhaData';

export interface NormalizedGeminiSourceReference {
  id: string;
  titleKa: string;
  titleHe: string;
  realmId?: SacredRealmId;
  bookId?: string;
  chapter?: number;
  tractateId?: string;
  dafId?: string;
  section?: string;
  quotedSnippetHe: string;
  explanationKa: string;
  navigable: boolean;
}

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/**
 * Normalize an AI endpoint's source metadata without inventing missing locations.
 * A source can be displayed without being navigable; navigation requires an exact
 * tractate + daf or a realm + book + chapter tuple.
 */
export function normalizeGeminiSourceReference(
  source: Record<string, unknown>,
  index: number
): NormalizedGeminiSourceReference {
  const rawRealm = nonEmptyString(source.realmId)?.replace(/_/g, '-');
  const realmId =
    rawRealm === 'talmud' || SACRED_REALMS.some((realm) => realm.id === rawRealm)
      ? (rawRealm as SacredRealmId)
      : undefined;
  const bookId = nonEmptyString(source.bookId);
  const chapterValue = Number(source.chapter);
  const chapter =
    source.chapter !== undefined &&
    source.chapter !== null &&
    Number.isFinite(chapterValue) &&
    chapterValue > 0
      ? chapterValue
      : undefined;
  const tractateId = nonEmptyString(source.tractateId);
  const rawDafId = nonEmptyString(source.dafId);
  const dafId = rawDafId && /^\d+[ab]$/i.test(rawDafId) ? rawDafId : undefined;
  const isTalmud = realmId === 'talmud' || (!realmId && Boolean(tractateId && dafId));
  const navigable = isTalmud
    ? Boolean(tractateId && dafId)
    : Boolean(realmId && bookId && chapter);
  const titleKa =
    nonEmptyString(source.labelKa) ||
    nonEmptyString(source.titleKa) ||
    [tractateId, dafId, bookId, chapter].filter(Boolean).join(' ') ||
    'წყაროს მითითება';

  return {
    id: `api-gem-src-${index}`,
    titleKa,
    titleHe:
      nonEmptyString(source.labelHe) ||
      nonEmptyString(source.titleHe) ||
      nonEmptyString(source.quoteHe) ||
      nonEmptyString(source.quotedSnippetHe) ||
      '',
    ...(realmId ? { realmId } : {}),
    ...(bookId ? { bookId } : {}),
    ...(chapter ? { chapter } : {}),
    ...(tractateId ? { tractateId } : {}),
    ...(dafId ? { dafId } : {}),
    ...(nonEmptyString(source.section) ? { section: nonEmptyString(source.section) } : {}),
    quotedSnippetHe:
      nonEmptyString(source.quoteHe) || nonEmptyString(source.quotedSnippetHe) || '',
    explanationKa: nonEmptyString(source.explanationKa) || '',
    navigable,
  };
}
