import React, { useMemo, useState } from 'react';
import { BookOpen, Search, X } from 'lucide-react';
import { InlineHebrewTranslator } from '../../components/InlineHebrewTranslator';
import { SefariaInAppLink } from '../../components/SefariaInAppLink';
import { localizeRefDisplay } from '../../talmud/utils/sefariaGeorgianCatalog';
import { fetchTorahSources } from './torahAiClient';
import type { TorahAiStrings } from './torahAiI18n';
import type {
  RetrievedTorahSource,
  TorahAiLang,
  TorahKnowledgeCategory,
  TorahKnowledgeNode,
  TorahStudyMode,
  TorahTopicScope,
} from './torahAiTypes';
import {
  getRelatedKnowledgeNodes,
  TORAH_KNOWLEDGE_CATALOG,
} from './torahKnowledgeCatalog';

export interface TorahKnowledgeNavProps {
  lang: TorahAiLang;
  strings: TorahAiStrings;
  onLaunchStudy: (params: {
    prompt: string;
    scope: TorahTopicScope;
    mode: TorahStudyMode;
    lessonTopic: string;
  }) => void;
  onOpenLocalTalmud?: ((tractateId: string, dafId: string) => void) | undefined;
  onClose: () => void;
}

const CATEGORY_ORDER: Array<'all' | TorahKnowledgeCategory> = [
  'all',
  'topics',
  'books',
  'tractates',
  'halacha',
  'primary',
  'commentaries',
];

export const TorahKnowledgeNav: React.FC<TorahKnowledgeNavProps> = ({
  lang,
  strings: s,
  onLaunchStudy,
  onOpenLocalTalmud,
  onClose,
}) => {
  const [category, setCategory] = useState<'all' | TorahKnowledgeCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedNode, setSelectedNode] = useState<TorahKnowledgeNode | null>(
    TORAH_KNOWLEDGE_CATALOG[0] ?? null,
  );
  const [previewSources, setPreviewSources] = useState<RetrievedTorahSource[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TORAH_KNOWLEDGE_CATALOG.filter((node) => {
      if (category !== 'all' && node.category !== category) return false;
      if (!q) return true;
      return (
        node.labels[lang].toLowerCase().includes(q) ||
        node.description[lang].toLowerCase().includes(q) ||
        node.canonicalRef.toLowerCase().includes(q)
      );
    });
  }, [category, search, lang]);

  const relatedNodes = useMemo(
    () => (selectedNode ? getRelatedKnowledgeNodes(selectedNode) : []),
    [selectedNode],
  );

  const handleSelectNode = async (node: TorahKnowledgeNode) => {
    setSelectedNode(node);
    setLoadError(false);
    setLoading(true);
    try {
      const res = await fetchTorahSources({
        query: node.query,
        scope: node.scope,
        limit: 4,
      });
      setPreviewSources(res.sources);
    } catch {
      setPreviewSources([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-testid="torah-knowledge-nav"
      className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 sm:px-6"
    >
      <header className="flex items-start justify-between gap-3 border-b border-border pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-serif font-semibold text-foreground">
            {s.knowledgeNavTitle}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">{s.knowledgeNavSubtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={s.close}
          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {/* Search + Category navigation */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={s.knowledgeSearchPlaceholder}
            data-testid="knowledge-search-input"
            className="min-h-[42px] w-full rounded-lg border border-border bg-card ps-9 pe-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {CATEGORY_ORDER.map((cat) => (
            <button
              key={cat}
              type="button"
              data-testid={`knowledge-cat-${cat}`}
              onClick={() => setCategory(cat)}
              className={`min-h-[34px] shrink-0 rounded-md px-3 text-xs font-medium cursor-pointer transition-colors ${
                category === cat
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {s.knowledgeCategories[cat]}
            </button>
          ))}
        </div>
      </div>

      {/* Two-column connected browser */}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-2 lg:col-span-2 max-h-[520px] overflow-y-auto pe-1">
          {filteredNodes.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {s.knowledgeNoResults}
            </p>
          ) : (
            filteredNodes.map((node) => {
              const active = selectedNode?.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  data-testid={`knowledge-node-${node.id}`}
                  onClick={() => void handleSelectNode(node)}
                  className={`block w-full rounded-xl border p-3 text-start transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--study-accent)] bg-[var(--study-accent)]/10'
                      : 'border-border bg-card hover:bg-muted/50'
                  }`}
                >
                  <p className="text-sm font-semibold text-foreground">{node.labels[lang]}</p>
                  <p className="mt-0.5 text-[11px] font-medium text-[var(--study-accent)]">
                    {localizeRefDisplay(node.canonicalRef, lang, node.labels.he, {
                      isTalmud: Boolean(node.localTalmud),
                    })}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                    {node.description[lang]}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Selected node details + live verified Sefaria preview */}
        <div className="lg:col-span-3 rounded-xl border border-border bg-card p-4 space-y-4">
          {selectedNode ? (
            <>
              <div className="space-y-1 border-b border-border/70 pb-3">
                <p className="text-[11px] font-medium text-[var(--study-accent)]">
                  {s.knowledgeCategories[selectedNode.category]} ·{' '}
                  {localizeRefDisplay(selectedNode.canonicalRef, lang, selectedNode.labels.he, {
                    isTalmud: Boolean(selectedNode.localTalmud),
                  })}
                </p>
                <h3 className="text-lg font-serif font-semibold text-foreground">
                  {selectedNode.labels[lang]}
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {selectedNode.description[lang]}
                </p>
              </div>

              {/* Action shortcuts into AI Rabbi modes & local Daf reader */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="knowledge-ask-btn"
                  onClick={() =>
                    onLaunchStudy({
                      prompt: `${selectedNode.canonicalRef}: ${selectedNode.description[lang]}`,
                      scope: selectedNode.scope,
                      mode: 'qa',
                      lessonTopic: selectedNode.labels[lang],
                    })
                  }
                  className="min-h-[36px] rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground cursor-pointer"
                >
                  {s.knowledgeAskRabbi}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onLaunchStudy({
                      prompt: selectedNode.canonicalRef,
                      scope: selectedNode.scope,
                      mode: 'deep_study',
                      lessonTopic: selectedNode.labels[lang],
                    })
                  }
                  className="min-h-[36px] rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  {s.knowledgeDeepStudy}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onLaunchStudy({
                      prompt: `${selectedNode.canonicalRef} ${selectedNode.query}`,
                      scope: selectedNode.scope,
                      mode: 'compare_opinions',
                      lessonTopic: selectedNode.labels[lang],
                    })
                  }
                  className="min-h-[36px] rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  {s.knowledgeCompare}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onLaunchStudy({
                      prompt: selectedNode.canonicalRef,
                      scope: selectedNode.scope,
                      mode: 'structured_study',
                      lessonTopic: selectedNode.labels[lang],
                    })
                  }
                  className="min-h-[36px] rounded-md border border-border px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  {s.knowledgeStructured}
                </button>
                {selectedNode.localTalmud && onOpenLocalTalmud && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLocalTalmud(
                        selectedNode.localTalmud!.tractateId,
                        selectedNode.localTalmud!.dafId,
                      )
                    }
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[var(--study-accent)]/40 px-3 text-xs font-medium text-[var(--study-accent)] cursor-pointer"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{s.openInReader}</span>
                  </button>
                )}
              </div>

              {/* Live verified source text preview */}
              <div className="space-y-2">
                {loading ? (
                  <p className="text-xs text-muted-foreground">{s.knowledgeLoading}</p>
                ) : loadError ? (
                  <p className="text-xs text-destructive">{s.knowledgeLoadError}</p>
                ) : previewSources.length > 0 ? (
                  previewSources.map((src) => {
                    const displayRef = localizeRefDisplay(src.canonicalRef, lang, src.heRef);
                    return (
                      <div
                        key={src.sourceId + src.canonicalRef}
                        className="rounded-lg border border-border/70 bg-background p-3 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{displayRef}</span>
                          <SefariaInAppLink
                            sefariaRef={src.canonicalRef}
                            sourceUrl={src.sourceUrl}
                            label={s.openSefaria}
                            titleKa={displayRef}
                            titleHe={src.heRef}
                            sourceKindLabelKa={s.knowledgeCategories[selectedNode.category]}
                            contextSnippetHe={src.heText}
                            externalAriaLabel={s.openExternalSefaria}
                            externalTitle={s.openExternalSefaria}
                            dataTestId={`knowledge-source-inapp-sefaria-${src.sourceId}`}
                            externalDataTestId={`knowledge-source-ext-sefaria-${src.sourceId}`}
                            buttonClassName="text-[11px]"
                            showPrimaryIcon={false}
                          />
                        </div>
                        {src.heText && (
                          <div className="space-y-2">
                            <p
                              dir="rtl"
                              lang="he"
                              className="line-clamp-4 font-serif text-sm leading-relaxed text-foreground/90"
                            >
                              {src.heText}
                            </p>
                            <InlineHebrewTranslator
                              text={src.heText}
                              fallbackEnglishText={src.enText}
                              uiLang={lang}
                              compact
                              testIdPrefix={`knowledge-he-translate-${src.sourceId}`}
                            />
                          </div>
                        )}
                        {src.enText && lang === 'en' && (
                          <p className="line-clamp-2 text-muted-foreground">{src.enText}</p>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSelectNode(selectedNode)}
                    className="text-xs font-medium text-[var(--study-accent)] hover:underline cursor-pointer"
                  >
                    {s.knowledgeOpenSource}
                  </button>
                )}
              </div>

              {/* Connected related topics / commentaries */}
              {relatedNodes.length > 0 && (
                <div className="border-t border-border/70 pt-3">
                  <p className="text-xs font-semibold text-muted-foreground">
                    {s.knowledgeRelated}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {relatedNodes.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => void handleSelectNode(rel)}
                        className="rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs text-foreground hover:border-[var(--study-accent)]/60 cursor-pointer"
                      >
                        {rel.labels[lang]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{s.knowledgeNoResults}</p>
          )}
        </div>
      </div>
    </div>
  );
};
