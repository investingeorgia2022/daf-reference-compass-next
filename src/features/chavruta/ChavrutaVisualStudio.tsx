import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ChavrutaDiagramStage } from './ChavrutaDiagramStage';
import { ChavrutaVisualMap } from './ChavrutaVisualMap';
import {
  getVisualKindLabel,
  type VisualArtifact,
  type VisualKind,
} from './visualTypes';

export interface ChavrutaVisualStudioProps {
  open: boolean;
  onClose: () => void;
  lang: string;
  folioLabel: string;
  history: VisualArtifact[];
  activeArtifact: VisualArtifact | null;
  loading: boolean;
  errorMessage: string | null;
  onSelectArtifact: (artifactId: string) => void;
  onGenerate: (kind: VisualKind, prompt: string, topic?: string) => void;
  readOnly?: boolean;
}

export const ChavrutaVisualStudio: React.FC<ChavrutaVisualStudioProps> = ({
  open,
  onClose,
  lang,
  folioLabel,
  history,
  activeArtifact,
  loading,
  errorMessage,
  onSelectArtifact,
  onGenerate,
  readOnly = false,
}) => {
  const [selectedKind, setSelectedKind] = useState<VisualKind>(activeArtifact?.kind ?? 'images');
  const [promptInput, setPromptInput] = useState<string>('');
  const [imageIdx, setImageIdx] = useState<number>(0);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  useEffect(() => {
    if (activeArtifact) {
      setSelectedKind(activeArtifact.kind);
      setImageIdx(0);
      setSelectedPinId(activeArtifact.map?.pins[0]?.id ?? null);
    }
  }, [activeArtifact]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const images = activeArtifact?.images ?? [];
  const currentImage = images[Math.min(imageIdx, Math.max(0, images.length - 1))] ?? null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promptInput.trim();
    if (!clean || loading) return;
    onGenerate(selectedKind, clean, clean.slice(0, 80));
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'ka' ? 'ვიზუალური განმარტება' : 'Visual explanation'}
      data-testid="chavruta-visual-studio"
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/82 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-6xl flex-col overflow-hidden border border-amber-200/25 bg-[#0b1120] text-[#f5f0e3] shadow-[0_24px_72px_rgba(0,0,0,0.88)] sm:h-[88vh] sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed top bar above app navigation */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200/15 bg-[#0b1120] px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              data-testid="chavruta-visual-back-btn"
              onClick={onClose}
              aria-label={lang === 'ka' ? 'უკან' : 'Back'}
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-400/12 px-2.5 text-[12px] font-semibold text-amber-100 hover:bg-amber-400/22 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>{lang === 'ka' ? 'უკან' : 'Back'}</span>
            </button>
            <div className="min-w-0">
              <h2 className="truncate text-[14.5px] font-semibold text-amber-50">
                {activeArtifact?.topic || (lang === 'ka' ? 'ვიზუალური სტუდია' : 'Visual Studio')}
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-100/60 tabular-nums">
                <span>{folioLabel || 'Beit Midrash'}</span>
                {activeArtifact && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{getVisualKindLabel(activeArtifact.kind, lang)}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="chavruta-visual-close-btn"
            onClick={onClose}
            aria-label={lang === 'ka' ? 'დახურვა' : 'Close'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 text-amber-100/85 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Main 2-zone workspace */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1.65fr)_minmax(290px,1fr)] lg:overflow-hidden">
          {/* Primary visual stage */}
          <section className="flex min-h-[340px] flex-col gap-3 border-b border-amber-200/15 p-4 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-5">
            {loading ? (
              <div className="flex min-h-[300px] flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-amber-200/15 bg-[#080e1c] p-6 text-center">
                <Loader2 className="h-7 w-7 animate-spin text-amber-300" />
                <p className="text-[13px] font-medium text-amber-100">
                  {selectedKind === 'images'
                    ? 'სურათების ძებნა ინტერნეტში (Wikimedia Commons)…'
                    : selectedKind === 'map'
                      ? 'რუკისა და გეოგრაფიული წერტილების მომზადება…'
                      : 'ინტერაქტიული სქემის აგება…'}
                </p>
              </div>
            ) : errorMessage && !activeArtifact ? (
              <div className="flex min-h-[260px] flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-rose-400/25 bg-rose-950/20 p-6 text-center text-[13px] text-rose-100">
                <p>{errorMessage}</p>
              </div>
            ) : !activeArtifact ? (
              <div className="flex min-h-[280px] flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-amber-200/20 bg-[#080e1c]/60 p-6 text-center">
                <Sparkles className="h-6 w-6 text-amber-300/80" />
                <div className="max-w-md space-y-1">
                  <p className="text-[14px] font-semibold text-amber-50">
                    აირჩიეთ რუკა, სურათი ან ანიმირებული სქემა
                  </p>
                  <p className="text-[12px] leading-relaxed text-amber-100/65">
                    მაგალითად: „როგორ კრავენ ციცითის ფოჩებს“, „ბეთ ჰამიკდაშის გეგმა“, „შაბათის 39 აკრძალული სამუშაო“, „იერუსალიმი და ბაბილონის აკადემიები“.
                  </p>
                </div>
                {!readOnly && (
                  <div className="mt-2 flex flex-wrap justify-center gap-2">
                    {[
                      { kind: 'images' as const, label: 'ბეთ ჰამიკდაშის ფოტოები', q: 'Second Temple Jerusalem model' },
                      { kind: 'diagram' as const, label: 'ციცითის კვანძების სქემა', q: 'როგორ კრავენ ციცითის ფოჩებს ნაბიჯ-ნაბიჯ' },
                      { kind: 'map' as const, label: 'სურა · პუმბედითა · იერუსალიმი', q: 'Jerusalem Sura Pumbedita Talmudic academies map' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setSelectedKind(preset.kind);
                          setPromptInput(preset.q);
                          onGenerate(preset.kind, preset.q, preset.label);
                        }}
                        className="rounded-lg border border-amber-200/25 bg-white/[0.04] px-3 py-1.5 text-[11.5px] font-medium text-amber-100 hover:bg-amber-400/15 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : activeArtifact.kind === 'diagram' && activeArtifact.diagram ? (
              <ChavrutaDiagramStage diagram={activeArtifact.diagram} lang={lang} />
            ) : activeArtifact.kind === 'map' && activeArtifact.map ? (
              <ChavrutaVisualMap
                mapData={activeArtifact.map}
                selectedPinId={selectedPinId}
                onSelectPin={setSelectedPinId}
              />
            ) : currentImage ? (
              <div className="flex h-full min-h-0 flex-col gap-3">
                <div className="relative flex min-h-[280px] flex-1 items-center justify-center overflow-hidden rounded-xl border border-amber-200/20 bg-[#05080f]">
                  <img
                    src={currentImage.thumbUrl}
                    alt={currentImage.title}
                    className="max-h-[54vh] w-full object-contain"
                  />
                  {images.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setImageIdx((i) => (i - 1 + images.length) % images.length)}
                        aria-label="Previous image"
                        className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white hover:bg-black/85 cursor-pointer"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageIdx((i) => (i + 1) % images.length)}
                        aria-label="Next image"
                        className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white hover:bg-black/85 cursor-pointer"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-start justify-between gap-2 px-0.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-[13px] font-semibold text-amber-50">{currentImage.title}</p>
                    {currentImage.description && (
                      <p className="line-clamp-2 text-[11.5px] leading-relaxed text-amber-100/75">
                        {currentImage.description}
                      </p>
                    )}
                    <p className="text-[10.5px] text-amber-100/55">
                      {currentImage.license}
                      {currentImage.credit ? ` · ${currentImage.credit}` : ''}
                    </p>
                  </div>
                  <a
                    href={currentImage.sourcePageUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-amber-200/25 px-2.5 text-[11px] font-medium text-amber-100 hover:bg-white/10"
                  >
                    <span>წყარო</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                {images.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {images.map((img, idx) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setImageIdx(idx)}
                        className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border transition-opacity cursor-pointer ${
                          idx === imageIdx
                            ? 'border-amber-300 opacity-100'
                            : 'border-white/15 opacity-60 hover:opacity-90'
                        }`}
                      >
                        <img
                          src={img.thumbUrl}
                          alt={img.title}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {errorMessage && activeArtifact && (
              <p className="rounded-lg border border-rose-400/25 bg-rose-950/25 px-3 py-2 text-[12px] text-rose-100">
                {errorMessage}
              </p>
            )}
          </section>

          {/* Control, explanation & history deck */}
          <aside className="flex min-h-0 flex-col gap-4 p-4 lg:overflow-y-auto lg:p-5">
            {!readOnly && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1 rounded-lg bg-[#080e1c] p-1">
                  {(
                    [
                      { id: 'images', icon: ImageIcon, label: 'სურათები' },
                      { id: 'diagram', icon: Sparkles, label: 'სქემა' },
                      { id: 'map', icon: MapPin, label: 'რუკა' },
                    ] as const
                  ).map((mode) => {
                    const Icon = mode.icon;
                    const active = selectedKind === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          setSelectedKind(mode.id);
                        }}
                        className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[11.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#D4A44A]/25 text-[#ffe8a6] border border-[#f3cb77]/65'
                            : 'text-amber-100/70 border border-transparent hover:text-amber-50 hover:bg-white/5'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-2">
                  <textarea
                    rows={2}
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder={
                      selectedKind === 'images'
                        ? 'ჩაწერეთ რა მოვძებნო ინტერნეტში…'
                        : selectedKind === 'map'
                          ? 'ჩაწერეთ ადგილი ან მარშრუტი…'
                          : 'ჩაწერეთ რა სქემა/ანიმაცია ავაგო…'
                    }
                    maxLength={320}
                    className="w-full resize-none rounded-lg border border-amber-200/20 bg-[#121a2e] px-3 py-2 text-[12.5px] text-[#f5f0e3] placeholder:text-amber-100/35 focus:border-amber-300/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loading || !promptInput.trim()}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#D4A44A] px-3 text-[12.5px] font-semibold text-stone-950 hover:bg-[#e2b45a] disabled:opacity-45 cursor-pointer"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>
                      {selectedKind === 'images'
                        ? 'სურათების ძებნა'
                        : selectedKind === 'map'
                          ? 'რუკის ჩვენება'
                          : 'სქემის შექმნა'}
                    </span>
                  </button>
                </form>
              </div>
            )}

            {/* Map pins list */}
            {activeArtifact?.kind === 'map' && activeArtifact.map && (
              <div className="space-y-2 border-t border-amber-200/15 pt-3">
                <h3 className="text-[12px] font-semibold text-amber-100/90">
                  {activeArtifact.map.title}
                </h3>
                {activeArtifact.map.subtitle && (
                  <p className="text-[11.5px] text-amber-100/65">{activeArtifact.map.subtitle}</p>
                )}
                <ul className="space-y-1.5">
                  {activeArtifact.map.pins.map((pin, idx) => {
                    const active = selectedPinId === pin.id;
                    return (
                      <li key={pin.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedPinId(pin.id)}
                          className={`w-full rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-300/60 bg-amber-400/14'
                              : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                          }`}
                        >
                          <div className="text-[12px] font-semibold text-amber-50 tabular-nums">
                            {idx + 1}. {pin.label}
                            {pin.hebrewLabel ? ` · ${pin.hebrewLabel}` : ''}
                          </div>
                          <p className="mt-0.5 text-[11px] leading-snug text-amber-100/70">
                            {pin.description}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {activeArtifact.map.epistemicNote && (
                  <p className="text-[10.5px] leading-relaxed text-amber-200/60">
                    {activeArtifact.map.epistemicNote}
                  </p>
                )}
              </div>
            )}

            {/* Diagram / image notes */}
            {activeArtifact?.kind === 'diagram' && activeArtifact.diagram?.epistemicNote && (
              <p className="border-t border-amber-200/15 pt-3 text-[11px] leading-relaxed text-amber-200/65">
                {activeArtifact.diagram.epistemicNote}
              </p>
            )}
            {activeArtifact?.note && activeArtifact.kind === 'images' && (
              <p className="border-t border-amber-200/15 pt-3 text-[11.5px] leading-relaxed text-amber-100/75">
                {activeArtifact.note}
              </p>
            )}

            {/* Session history */}
            {history.length > 1 && (
              <div className="space-y-2 border-t border-amber-200/15 pt-3">
                <h3 className="text-[11.5px] font-semibold text-amber-100/75">
                  სესიის ვიზუალები ({history.length})
                </h3>
                <ul className="space-y-1">
                  {history.map((item) => {
                    const active = item.id === activeArtifact?.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onSelectArtifact(item.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] cursor-pointer ${
                            active
                              ? 'bg-amber-400/20 text-amber-50 font-semibold'
                              : 'text-amber-100/75 hover:bg-white/5'
                          }`}
                        >
                          <span className="truncate">{item.topic}</span>
                          <span className="shrink-0 text-[10px] text-amber-200/65">
                            {getVisualKindLabel(item.kind, lang)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>,
    document.body
  );
};
