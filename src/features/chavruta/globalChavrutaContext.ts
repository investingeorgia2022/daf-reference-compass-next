import type { ChavrutaPassageContext } from './chavrutaTypes';

export const GLOBAL_CHAVRUTA_CONTEXT_EVENT = 'talmud-chavruta-context-update';

let latestContext: ChavrutaPassageContext | null = null;
let activePdfCanvasProvider: (() => HTMLCanvasElement | null) | null = null;

export function publishChavrutaContext(context: ChavrutaPassageContext): void {
  latestContext = context;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<ChavrutaPassageContext>(GLOBAL_CHAVRUTA_CONTEXT_EVENT, {
        detail: context,
      })
    );
  }
}

export function getLatestChavrutaContext(): ChavrutaPassageContext | null {
  return latestContext;
}

export function registerChavrutaPdfCanvasProvider(
  provider: (() => HTMLCanvasElement | null) | null
): void {
  activePdfCanvasProvider = provider;
}

export function getRegisteredChavrutaPdfCanvas(): HTMLCanvasElement | null {
  try {
    return activePdfCanvasProvider ? activePdfCanvasProvider() : null;
  } catch {
    return null;
  }
}
