import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MAX_SESSION_VISUALS,
  sanitizeVisualArtifact,
  type VisualArtifact,
  type VisualKind,
  type VisualRequest,
} from './visualTypes';

export interface UseVisualStudioOptions {
  lang: string;
  getFolioLabel: () => string;
  getContextSnippet?: () => string;
  onArtifactGenerated?: (artifact: VisualArtifact) => void;
  onStudioClosed?: () => void;
}

export interface VisualStudioState {
  visualHistory: VisualArtifact[];
  activeVisual: VisualArtifact | null;
  visualOpen: boolean;
  visualLoading: boolean;
  visualError: string | null;
  visualOffer: VisualRequest | null;
  openVisualStudio: (preferredArtifactId?: string) => void;
  closeVisualStudio: (notify?: boolean) => void;
  generateVisual: (
    kind: VisualKind,
    prompt: string,
    topic?: string,
    origin?: VisualRequest['origin']
  ) => Promise<VisualArtifact | null>;
  receiveVisualOffer: (req: VisualRequest) => void;
  acceptVisualOffer: () => Promise<VisualArtifact | null>;
  dismissVisualOffer: () => void;
  selectVisualArtifact: (artifactId: string) => void;
  applyExternalArtifact: (artifact: VisualArtifact | null, autoOpen?: boolean) => void;
  resetVisualStudio: () => void;
}

function makeVisualId(prefix = 'vis'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function useVisualStudio(options: UseVisualStudioOptions): VisualStudioState {
  const [visualHistory, setVisualHistory] = useState<VisualArtifact[]>([]);
  const [activeVisual, setActiveVisual] = useState<VisualArtifact | null>(null);
  const [visualOpen, setVisualOpen] = useState<boolean>(false);
  const [visualLoading, setVisualLoading] = useState<boolean>(false);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [visualOffer, setVisualOffer] = useState<VisualRequest | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const langRef = useRef<string>(options.lang);
  const getFolioLabelRef = useRef(options.getFolioLabel);
  const getContextSnippetRef = useRef(options.getContextSnippet);
  const onArtifactGeneratedRef = useRef(options.onArtifactGenerated);
  const onStudioClosedRef = useRef(options.onStudioClosed);
  const visualOfferRef = useRef<VisualRequest | null>(visualOffer);
  const visualHistoryRef = useRef<VisualArtifact[]>(visualHistory);

  langRef.current = options.lang;
  getFolioLabelRef.current = options.getFolioLabel;
  getContextSnippetRef.current = options.getContextSnippet;
  onArtifactGeneratedRef.current = options.onArtifactGenerated;
  onStudioClosedRef.current = options.onStudioClosed;
  visualOfferRef.current = visualOffer;
  visualHistoryRef.current = visualHistory;

  const pushArtifact = useCallback((artifact: VisualArtifact, autoOpen = true) => {
    setVisualHistory((prev) => {
      const next = [artifact, ...prev.filter((item) => item.id !== artifact.id)].slice(
        0,
        MAX_SESSION_VISUALS
      );
      return next;
    });
    setActiveVisual(artifact);
    setVisualError(null);
    if (autoOpen) {
      setVisualOpen(true);
    }
  }, []);

  const openVisualStudio = useCallback((preferredArtifactId?: string) => {
    if (preferredArtifactId) {
      const match = visualHistoryRef.current.find((a) => a.id === preferredArtifactId);
      if (match) {
        setActiveVisual(match);
      }
    }
    setVisualOpen(true);
  }, []);

  const closeVisualStudio = useCallback((notify = true) => {
    setVisualOpen(false);
    if (notify) {
      onStudioClosedRef.current?.();
    }
  }, []);

  const generateVisual = useCallback(
    async (
      kind: VisualKind,
      rawPrompt: string,
      rawTopic?: string,
      _origin: VisualRequest['origin'] = 'user'
    ): Promise<VisualArtifact | null> => {
      const prompt = rawPrompt.trim();
      const topic = (rawTopic ?? '').trim() || prompt.slice(0, 80);
      if (!prompt && !topic) return null;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setVisualOffer(null);
      setVisualOpen(true);
      setVisualLoading(true);
      setVisualError(null);

      try {
        const res = await fetch('/api/chavruta/generate-visual', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            kind,
            topic,
            prompt: prompt || topic,
            lang: langRef.current,
            folioLabel: getFolioLabelRef.current(),
            contextSnippet: getContextSnippetRef.current?.()?.slice(0, 2400) ?? '',
          }),
        });

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          message?: string;
          artifact?: unknown;
        } | null;

        if (controller.signal.aborted) return null;

        if (!res.ok || !data?.ok) {
          setVisualError(
            data?.message || 'ვიზუალური მასალის მომზადება ვერ მოხერხდა. სცადეთ თავიდან.'
          );
          return null;
        }

        const safe = sanitizeVisualArtifact(data.artifact);
        if (!safe) {
          setVisualError('მიღებული ვიზუალური მონაცემი ვერ დამუშავდა. სცადეთ სხვა მოთხოვნა.');
          return null;
        }

        pushArtifact(safe, true);
        onArtifactGeneratedRef.current?.(safe);
        return safe;
      } catch (err) {
        if (controller.signal.aborted) return null;
        const msg =
          err instanceof Error && err.name === 'AbortError'
            ? null
            : 'ქსელის შეცდომა ვიზუალური მასალის ჩატვირთვისას.';
        if (msg) setVisualError(msg);
        return null;
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setVisualLoading(false);
        }
      }
    },
    [pushArtifact]
  );

  const receiveVisualOffer = useCallback((req: VisualRequest) => {
    setVisualOffer(req);
  }, []);

  const acceptVisualOffer = useCallback(async (): Promise<VisualArtifact | null> => {
    const offer = visualOfferRef.current;
    if (!offer) return null;
    setVisualOffer(null);
    return generateVisual(offer.kind, offer.prompt, offer.topic, offer.origin);
  }, [generateVisual]);

  const dismissVisualOffer = useCallback(() => {
    setVisualOffer(null);
  }, []);

  const selectVisualArtifact = useCallback((artifactId: string) => {
    const match = visualHistoryRef.current.find((a) => a.id === artifactId);
    if (match) {
      setActiveVisual(match);
      setVisualError(null);
    }
  }, []);

  const applyExternalArtifact = useCallback(
    (artifact: VisualArtifact | null, autoOpen = true) => {
      if (!artifact) {
        setVisualOpen(false);
        return;
      }
      const safe = sanitizeVisualArtifact(artifact);
      if (!safe) return;
      setVisualOffer(null);
      setVisualLoading(false);
      pushArtifact(safe, autoOpen);
    },
    [pushArtifact]
  );

  const resetVisualStudio = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setVisualHistory([]);
    setActiveVisual(null);
    setVisualOpen(false);
    setVisualLoading(false);
    setVisualError(null);
    setVisualOffer(null);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return {
    visualHistory,
    activeVisual,
    visualOpen,
    visualLoading,
    visualError,
    visualOffer,
    openVisualStudio,
    closeVisualStudio,
    generateVisual,
    receiveVisualOffer,
    acceptVisualOffer,
    dismissVisualOffer,
    selectVisualArtifact,
    applyExternalArtifact,
    resetVisualStudio,
  };
}

export { makeVisualId };
