// @ts-nocheck
import type { ShasMatchMode, ShasSectionFilter } from '../types/shasSearch';

export interface ShasSearchWorkspaceSnapshot {
  query: string;
  selectedSections: ShasSectionFilter[];
  sederId: string;
  tractateId: string;
  matchMode: ShasMatchMode;
  includeAiSemantic: boolean;
  page: number;
  selectedItemId: string | null;
  workspaceScrollTop: number;
  resultsScrollTop: number;
}

export type SearchReturnSnapshot =
  | {
      scope: 'daf';
      query: string;
      activeIndex: number;
      listScrollTop: number;
      listHeight: number;
      listCollapsed: boolean;
      savedAt: number;
    }
  | {
      scope: 'shas';
      source: 'modal' | 'panel';
      query: string;
      workspace: ShasSearchWorkspaceSnapshot;
      panelScrollTop?: number;
      savedAt: number;
    };

export const SEARCH_RETURN_CHANGED_EVENT = 'talmud-search-return-changed';
export const RESTORE_DAF_SEARCH_EVENT = 'talmud-restore-daf-search';

let activeSnapshot: SearchReturnSnapshot | null = null;

function emitChange(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(SEARCH_RETURN_CHANGED_EVENT, { detail: { snapshot: activeSnapshot } })
  );
}

export type SearchReturnSnapshotInput =
  | (Omit<Extract<SearchReturnSnapshot, { scope: 'daf' }>, 'savedAt'> & { savedAt?: number })
  | (Omit<Extract<SearchReturnSnapshot, { scope: 'shas' }>, 'savedAt'> & { savedAt?: number });

export function saveSearchReturnSnapshot(snapshot: SearchReturnSnapshotInput): void {
  activeSnapshot = {
    ...snapshot,
    savedAt: snapshot.savedAt ?? Date.now(),
  } as SearchReturnSnapshot;
  emitChange();
}

export function getSearchReturnSnapshot(): SearchReturnSnapshot | null {
  return activeSnapshot;
}

export function clearSearchReturnSnapshot(): void {
  if (!activeSnapshot) return;
  activeSnapshot = null;
  emitChange();
}

export function triggerReturnToSearch(): boolean {
  if (typeof window === 'undefined' || !activeSnapshot) return false;
  const snap = activeSnapshot;
  if (snap.scope === 'shas' && snap.source === 'modal') {
    window.dispatchEvent(
      new CustomEvent('talmud-open-shas-search', {
        detail: { query: snap.query, restoreSnapshot: snap.workspace },
      })
    );
    return true;
  }
  window.dispatchEvent(
    new CustomEvent(RESTORE_DAF_SEARCH_EVENT, { detail: { snapshot: snap } })
  );
  return true;
}
