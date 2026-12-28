import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';
import { parseRefMetadata } from './torahCitationValidator';

export interface LegacyTalmudSourceCard {
  realmId?: 'talmud' | undefined;
  tractateId?: string | undefined;
  dafId?: string | undefined;
  labelKa: string;
  labelHe: string;
  quoteHe: string;
  explanationKa: string;
}

/**
 * Build the legacy AI Rabbi's source cards exclusively from retrieval results.
 * No source location or quotation is inferred from model-generated text.
 */
export function buildLegacyTalmudSourceCards(
  sources: RetrievedTorahSource[],
  maxSources = 5,
): LegacyTalmudSourceCard[] {
  return sources
    .filter((source) =>
      Boolean(
        source.canonicalRef.trim() &&
          (source.heText?.trim() || source.enText?.trim() || source.kaText?.trim()),
      ),
    )
    .slice(0, Math.min(Math.max(maxSources, 0), 5))
    .map((source) => {
      const localTalmud = source.localTalmud ?? parseRefMetadata(source.canonicalRef).localTalmud;
      return {
        ...(localTalmud
          ? {
              realmId: 'talmud' as const,
              tractateId: localTalmud.tractateId,
              dafId: localTalmud.dafId,
            }
          : {}),
        labelKa: source.canonicalRef,
        labelHe: source.heRef || '',
        quoteHe: source.heText || '',
        explanationKa: '',
      };
    });
}
