import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CHAVRUTA_MAX_RAW_TEXT_CHARS,
  countWords,
  type AttachedContextSource,
  type ContextSourceType,
} from './contextTextTypes';
import { extractDocumentTextFromFile } from './documentTextExtractor';
import { SheetResizeHandle, useResizableSheet } from '../../talmud/components/useResizableSheet';

export interface ChavrutaContextDrawerProps {
  open: boolean;
  onClose: () => void;
  lang: string;
  folioLabel: string;
  topicContext?: string;
  sources: AttachedContextSource[];
  readOnly?: boolean;
  isRoomMode?: boolean;
  onAddSource: (source: AttachedContextSource) => { ok: boolean; warning?: string } | void;
  onToggleSource: (id: string, enabled: boolean) => void;
  onToggleSaveLocally?: (id: string, savedLocally: boolean) => { ok: boolean; warning?: string } | void;
  onRemoveSource: (id: string) => void;
  onOpenGeminiSettings?: () => void;
}

const SOURCE_TYPE_LABEL: Record<ContextSourceType, string> = {
  paste: 'ტექსტი',
  txt: 'TXT',
  pdf: 'PDF',
  docx: 'DOCX',
};

export const ChavrutaContextDrawer: React.FC<ChavrutaContextDrawerProps> = ({
  open,
  onClose,
  lang,
  folioLabel,
  topicContext,
  sources,
  readOnly = false,
  isRoomMode = false,
  onAddSource,
  onToggleSource,
  onToggleSaveLocally,
  onRemoveSource,
  onOpenGeminiSettings,
}) => {
  const [title, setTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [sourceType, setSourceType] = useState<ContextSourceType>('paste');
  const [focusNote, setFocusNote] = useState('');
  const [saveLocally, setSaveLocally] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [stage, setStage] = useState<'idle' | 'reading' | 'analyzing' | 'done'>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isBusy = stage === 'reading' || stage === 'analyzing';

  const handleFile = useCallback(async (file: File) => {
    setErrorMsg(null);
    setNotice(null);
    setStage('reading');
    const result = await extractDocumentTextFromFile(file);
    if (!result.ok) {
      setStage('idle');
      setErrorMsg(result.message);
      return;
    }
    setTitle((prev) => prev.trim() || result.title);
    setSourceType(result.sourceType);
    setRawText(result.text);
    setStage('idle');
    setNotice(
      result.truncated
        ? `ფაილი წაკითხულია (შეკვეცილია ${CHAVRUTA_MAX_RAW_TEXT_CHARS.toLocaleString()} სიმბოლომდე).`
        : result.pageCount
          ? `წაკითხულია ${result.pageCount} გვერდი · ${countWords(result.text).toLocaleString()} სიტყვა.`
          : `წაკითხულია ${countWords(result.text).toLocaleString()} სიტყვა.`
    );
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      if (readOnly || isBusy) return;
      const file = e.dataTransfer.files?.[0];
      if (file) void handleFile(file);
    },
    [handleFile, isBusy, readOnly]
  );

  const handleSubmit = useCallback(async () => {
    const cleanText = rawText.trim();
    if (!cleanText) {
      setErrorMsg('ჩასვით ტექსტი ან ატვირთეთ TXT, PDF ან DOCX ფაილი.');
      return;
    }
    setErrorMsg(null);
    setErrorCode(null);
    setNotice(null);
    setStage('analyzing');
    try {
      const response = await fetch('/api/chavruta/analyze-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim() || 'დამატებული ტექსტი',
          sourceType,
          text: cleanText.slice(0, CHAVRUTA_MAX_RAW_TEXT_CHARS),
          folioLabel,
          topicContext: (topicContext ?? '').slice(0, 12_000),
          focusNote: focusNote.trim(),
          lang,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        message?: string;
        source?: AttachedContextSource;
      } | null;

      if (!response.ok || !data?.ok || !data.source) {
        setStage('idle');
        setErrorCode(data?.code ?? null);
        setErrorMsg(data?.message || 'ტექსტის ანალიზი ვერ მოხერხდა. სცადეთ თავიდან.');
        return;
      }

      const finalSource: AttachedContextSource = {
        ...data.source,
        savedLocally: isRoomMode ? false : saveLocally,
      };
      const addRes = onAddSource(finalSource);
      setExpandedId(finalSource.id);
      setRawText('');
      setTitle('');
      setFocusNote('');
      setSourceType('paste');
      setStage('done');
      setNotice(
        addRes && 'warning' in addRes && addRes.warning
          ? addRes.warning
          : 'ჩუმად დაემატა კონტექსტში — ხავრუთა გამოიყენებს მომავალ პასუხებში.'
      );
      window.setTimeout(() => {
        setStage((cur) => (cur === 'done' ? 'idle' : cur));
      }, 2800);
    } catch {
      setStage('idle');
      setErrorMsg('ქსელის შეცდომა ანალიზის დროს. სცადეთ თავიდან.');
    }
  }, [
    rawText,
    title,
    sourceType,
    folioLabel,
    topicContext,
    focusNote,
    lang,
    isRoomMode,
    saveLocally,
    onAddSource,
  ]);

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

  const drawerSheet = useResizableSheet({
    snapPoints: [0.45, 0.85, 0.98],
    defaultRatio: 0.85,
    closeThreshold: 0.22,
    minRatio: 0.2,
    maxRatio: 0.98,
    onClose,
    resetKey: open ? 'open' : 'closed',
    enabled: open,
  });

  if (!open || typeof document === 'undefined') return null;

  const activeCount = sources.filter((s) => s.enabled).length;
  const wordCount = countWords(rawText);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="დამატებითი ტექსტის ანალიზი"
      data-testid="chavruta-context-drawer"
      className="fixed inset-0 z-[999] flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        data-chavruta-context-sheet-height={String(Math.round(drawerSheet.ratio * 100))}
        style={
          {
            '--sheet-h': drawerSheet.heightCss,
            transition: drawerSheet.isDragging
              ? 'none'
              : 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          } as React.CSSProperties
        }
        className="flex h-[var(--sheet-h)] max-h-[98dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-amber-200/25 bg-[#0b1120] text-[#f5f0e3] shadow-[0_24px_70px_rgba(0,0,0,0.85)] sm:h-auto sm:max-h-[88vh] sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <SheetResizeHandle
          {...drawerSheet.handleProps}
          data-chavruta-context-drag-handle="true"
          isDragging={drawerSheet.isDragging}
          isDark={true}
          label="კონტექსტის პანელის სიმაღლის შეცვლა"
          className="sm:hidden min-h-[34px]"
        />
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200/15 bg-[#0b1120] px-3 pb-3 pt-1 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              data-testid="chavruta-context-back-btn"
              onClick={onClose}
              aria-label={lang === 'ka' ? 'უკან' : 'Back'}
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-400/12 px-2.5 text-[12px] font-semibold text-amber-100 transition-colors hover:bg-amber-400/22 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-300"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>{lang === 'ka' ? 'უკან' : 'Back'}</span>
            </button>
            <div className="min-w-0">
              <h2 className="truncate text-[14.5px] font-semibold tracking-tight text-amber-50">
                წყაროს ტექსტი და ანალიზი
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-100/60 tabular-nums">
                <span>{folioLabel || 'აქტიური დაფი'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeCount} / {sources.length} აქტიური
                </span>
                {isRoomMode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>ჯგუფური კონტექსტი</span>
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="chavruta-context-close-btn"
            onClick={onClose}
            aria-label="დახურვა"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 text-amber-100/85 transition-colors hover:bg-white/10 hover:text-amber-50 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-300"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-2 lg:overflow-hidden">
          {/* Left / Top Zone: Input */}
          <section className="flex flex-col gap-3.5 border-b border-amber-200/15 p-5 lg:overflow-y-auto lg:border-b-0 lg:border-r">
            {readOnly ? (
              <div className="rounded-lg border border-amber-200/15 bg-white/[0.03] p-4 text-[12.5px] leading-relaxed text-amber-100/75">
                ჯგუფურ ოთახში დამატებითი წყაროების დამატება და წაშლა შეუძლია მასპინძელს ან თანამასპინძელს.
                ყველა მიმაგრებული წყაროს ანალიზი ხელმისაწვდომია მარჯვნივ.
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="chavruta-ctx-title" className="text-[12px] font-medium text-amber-100/80">
                    სათაური
                  </label>
                  <input
                    id="chavruta-ctx-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="მაგ., ლექციის ჩანაწერი ან სტატია"
                    disabled={isBusy}
                    maxLength={120}
                    className="h-10 rounded-lg border border-amber-200/20 bg-[#121a2e] px-3 text-[16px] sm:text-[13px] text-[#f5f0e3] placeholder:text-amber-100/35 focus:border-amber-300/60 focus:outline-none"
                  />
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!isBusy) setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`flex items-center justify-between gap-3 rounded-lg border border-dashed px-3.5 py-3 transition-colors ${
                    isDragging
                      ? 'border-amber-300/80 bg-amber-300/10'
                      : 'border-amber-200/25 bg-white/[0.02]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Upload className="h-4 w-4 shrink-0 text-amber-300/85" aria-hidden="true" />
                    <div className="min-w-0 text-[12px] text-amber-100/80">
                      <p className="truncate font-medium">ფაილის ატვირთვა</p>
                      <p className="text-[11px] text-amber-100/50">TXT · PDF · DOCX (15 MB-მდე)</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 shrink-0 rounded-lg border border-amber-200/30 bg-[#162038] px-3 text-[12px] font-medium text-amber-50 transition-colors hover:bg-amber-300/15 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    არჩევა
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleFile(f);
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="chavruta-ctx-text" className="text-[12px] font-medium text-amber-100/80">
                      ტექსტი
                    </label>
                    <span className="text-[11px] text-amber-100/50 tabular-nums">
                      {wordCount.toLocaleString()} სიტყვა · {rawText.length.toLocaleString()} სიმბოლო
                    </span>
                  </div>
                  <textarea
                    id="chavruta-ctx-text"
                    value={rawText}
                    onChange={(e) => {
                      setRawText(e.target.value);
                      if (sourceType !== 'paste' && e.target.value.length === 0) {
                        setSourceType('paste');
                      }
                    }}
                    placeholder="ჩასვით დიდი ტექსტი, კომენტარი, სტატია ან ლექციის კონსპექტი…"
                    disabled={isBusy}
                    rows={8}
                    className="min-h-[170px] w-full resize-y rounded-lg border border-amber-200/20 bg-[#121a2e] p-3 text-[16px] sm:text-[13px] leading-relaxed text-[#f5f0e3] placeholder:text-amber-100/35 focus:border-amber-300/60 focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="chavruta-ctx-focus" className="text-[12px] font-medium text-amber-100/80">
                    ფოკუსის მინიშნება (არასავალდებულო)
                  </label>
                  <input
                    id="chavruta-ctx-focus"
                    type="text"
                    value={focusNote}
                    onChange={(e) => setFocusNote(e.target.value)}
                    placeholder="მაგ., შეადარე რაშის მოსაზრებას მიმდინარე დაფზე"
                    disabled={isBusy}
                    maxLength={240}
                    className="h-10 rounded-lg border border-amber-200/20 bg-[#121a2e] px-3 text-[16px] sm:text-[12.5px] text-[#f5f0e3] placeholder:text-amber-100/35 focus:border-amber-300/60 focus:outline-none"
                  />
                </div>

                {!isRoomMode && (
                  <label className="flex min-h-[44px] items-center justify-between gap-3 border-t border-amber-200/10 pt-3 text-[12.5px] text-amber-100/85 cursor-pointer">
                    <span>შენახვა ბრაუზერში (გვერდის განახლების შემდეგაც)</span>
                    <input
                      type="checkbox"
                      checked={saveLocally}
                      disabled={isBusy}
                      onChange={(e) => setSaveLocally(e.target.checked)}
                      className="h-4 w-4 accent-amber-400"
                    />
                  </label>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    data-testid="chavruta-context-error"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-400/35 bg-rose-500/12 px-3 py-2 text-[12px] text-rose-100"
                  >
                    <span className="min-w-0 flex-1">{errorMsg}</span>
                    {onOpenGeminiSettings &&
                      (errorCode === 'missing_api_key' ||
                        errorCode === 'byok_invalid_key' ||
                        errorCode === 'byok_forbidden' ||
                        /api.?key|გასაღებ/i.test(errorMsg)) && (
                        <button
                          type="button"
                          data-testid="chavruta-context-open-key-settings"
                          onClick={onOpenGeminiSettings}
                          className="inline-flex min-h-[36px] shrink-0 items-center rounded-md border border-amber-300/55 bg-amber-400/20 px-3 text-[11.5px] font-semibold text-amber-100 hover:bg-amber-400/30 whitespace-nowrap cursor-pointer"
                        >
                          გასაღების დამატება
                        </button>
                      )}
                  </div>
                )}
                {notice && !errorMsg && (
                  <p className="rounded-lg border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-[12px] text-amber-100">
                    {notice}
                  </p>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-amber-100/50">
                    {stage === 'reading'
                      ? 'ფაილი იკითხება…'
                      : stage === 'analyzing'
                        ? 'მუშავდება დაფთან კავშირი…'
                        : 'ჩუმად ემატება კონტექსტში'}
                  </span>
                  <button
                    type="button"
                    data-testid="chavruta-context-submit-btn"
                    disabled={isBusy || !rawText.trim()}
                    onClick={() => void handleSubmit()}
                    className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[#c9963b] px-4 text-[12.5px] font-semibold text-[#0b1120] transition-colors hover:bg-[#dba94e] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                  >
                    {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{isBusy ? 'ანალიზი…' : 'გაანალიზე და ჩაამატე'}</span>
                  </button>
                </div>
              </>
            )}
          </section>

          {/* Right / Bottom Zone: Attached sources */}
          <section className="flex min-h-0 flex-col p-5 lg:overflow-y-auto">
            <h3 className="mb-3 text-[12.5px] font-semibold text-amber-100/90">
              მიმაგრებული წყაროები ({sources.length})
            </h3>

            {sources.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center text-amber-100/55">
                <BookOpen className="mb-2.5 h-6 w-6 text-amber-200/40" aria-hidden="true" />
                <p className="text-[13px] font-medium text-amber-100/75">წყარო ჯერ არ არის დამატებული</p>
                <p className="mt-1 max-w-xs text-[12px] leading-relaxed">
                  დამატებული ტექსტი გაანალიზდება მიმდინარე თემასთან კავშირში და ჩუმად ჩაერთვება რაბის მსჯელობაში.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-amber-200/12">
                {sources.map((src) => {
                  const expanded = expandedId === src.id;
                  return (
                    <li key={src.id} className="py-3.5 first:pt-0">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : src.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-300 rounded"
                        >
                          <div className="flex items-center gap-1.5">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-amber-300/80" aria-hidden="true" />
                            <span className={`truncate text-[13px] font-semibold ${src.enabled ? 'text-amber-50' : 'text-amber-100/45 line-through'}`}>
                              {src.title}
                            </span>
                            {expanded ? (
                              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-amber-100/55" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-amber-100/55" aria-hidden="true" />
                            )}
                          </div>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-100/55 tabular-nums">
                            <span>{SOURCE_TYPE_LABEL[src.sourceType]}</span>
                            <span aria-hidden="true">·</span>
                            <span>{src.wordCount.toLocaleString()} სიტყვა</span>
                            {src.linkedFolioLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{src.linkedFolioLabel}</span>
                              </>
                            )}
                            {src.savedLocally && !isRoomMode && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>შენახულია</span>
                              </>
                            )}
                          </p>
                        </button>

                        {!readOnly && (
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              aria-pressed={src.enabled}
                              onClick={() => onToggleSource(src.id, !src.enabled)}
                              className={`h-8 rounded-md border px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                                src.enabled
                                  ? 'border-amber-300/50 bg-amber-400/18 text-amber-100'
                                  : 'border-white/15 bg-white/5 text-amber-100/60 hover:bg-white/10'
                              }`}
                            >
                              {src.enabled ? 'აქტიური' : 'გამორთული'}
                            </button>
                            <button
                              type="button"
                              aria-label="წყაროს წაშლა"
                              onClick={() => onRemoveSource(src.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-rose-200/80 transition-colors hover:bg-rose-500/20 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {expanded && (
                        <div className="mt-3 space-y-2.5 border-t border-amber-200/10 pt-3 text-[12px] leading-relaxed text-[#ece4d2]">
                          <div>
                            <p className="text-[11px] font-semibold text-amber-200/80">შეჯამება</p>
                            <p className="mt-0.5 text-amber-50/90">{src.analysis.summary}</p>
                          </div>
                          {src.analysis.connectionsToTopic.length > 0 && (
                            <div>
                              <p className="text-[11px] font-semibold text-amber-200/80">
                                კავშირი მიმდინარე თემასთან
                              </p>
                              <ul className="mt-0.5 list-disc space-y-1 pl-4 text-amber-50/85">
                                {src.analysis.connectionsToTopic.map((c, i) => (
                                  <li key={i}>{c}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {src.analysis.keyTheses.length > 0 && (
                            <div>
                              <p className="text-[11px] font-semibold text-amber-200/80">ძირითადი თეზისები</p>
                              <ul className="mt-0.5 list-disc space-y-1 pl-4 text-amber-50/85">
                                {src.analysis.keyTheses.map((t, i) => (
                                  <li key={i}>{t}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {src.analysis.tensionsOrQuestions.length > 0 && (
                            <div>
                              <p className="text-[11px] font-semibold text-amber-200/80">
                                კითხვები და წინააღმდეგობები
                              </p>
                              <ul className="mt-0.5 list-disc space-y-1 pl-4 text-amber-50/85">
                                {src.analysis.tensionsOrQuestions.map((q, i) => (
                                  <li key={i}>{q}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {src.analysis.keyTerms.length > 0 && (
                            <p className="text-[11px] text-amber-100/65">
                              ცნებები: {src.analysis.keyTerms.join(' · ')}
                            </p>
                          )}
                          {src.analysis.relevantExcerpts.length > 0 && (
                            <div className="space-y-1.5 border-t border-amber-200/10 pt-2">
                              <p className="text-[11px] font-semibold text-amber-200/80">ამონარიდები</p>
                              {src.analysis.relevantExcerpts.map((ex, i) => (
                                <blockquote
                                  key={i}
                                  dir="auto"
                                  className="rounded-md bg-white/[0.03] px-3 py-1.5 text-[11.5px] italic text-amber-100/80"
                                >
                                  „{ex}“
                                </blockquote>
                              ))}
                            </div>
                          )}
                          {!readOnly && !isRoomMode && onToggleSaveLocally && (
                            <label className="flex items-center justify-between gap-2 border-t border-amber-200/10 pt-2.5 text-[11.5px] text-amber-100/75 cursor-pointer">
                              <span>ბრაუზერში შენახვა</span>
                              <input
                                type="checkbox"
                                checked={src.savedLocally}
                                onChange={(e) => onToggleSaveLocally(src.id, e.target.checked)}
                                className="h-4 w-4 accent-amber-400"
                              />
                            </label>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>,
    document.body
  );
};
