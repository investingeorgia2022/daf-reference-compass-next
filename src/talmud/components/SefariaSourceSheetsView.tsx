// @ts-nocheck
import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  formatSourceSheetAsText,
  SefariaPaperTheme,
  SefariaSourceSheet,
} from '../utils/sefariaGeorgianStorage';
import { localizeRefKa } from '../utils/sefariaGeorgianCatalog';
import { SefariaAudioSettings, SefariaTtsReadingMode } from '../utils/sefariaAudioStorage';
import { SefariaTtsPassage, SefariaTtsSnapshot } from '../utils/sefariaTtsEngine';
import { SefariaAudioHighlightText } from './SefariaAudioHighlightText';

interface SefariaSourceSheetsViewProps {
  sheets: SefariaSourceSheet[];
  activeSheetId: string | null;
  onSelectSheet: (id: string | null) => void;
  onCreateSheet: (title: string, description: string) => void;
  onUpdateSheetMeta: (id: string, title: string, description: string) => void;
  onDeleteSheet: (id: string) => void;
  onAddNoteBlock: (sheetId: string, noteText: string) => void;
  onUpdateNoteBlock: (sheetId: string, blockId: string, noteText: string) => void;
  onMoveBlock: (sheetId: string, blockId: string, direction: 'up' | 'down') => void;
  onDeleteBlock: (sheetId: string, blockId: string) => void;
  onOpenSourceRef: (ref: string) => void;
  paperTheme: SefariaPaperTheme;
  onPlayAudioQueue?: (
    queue: SefariaTtsPassage[],
    startIndex: number,
    mode?: SefariaTtsReadingMode,
  ) => void;
  audioSnapshot?: SefariaTtsSnapshot;
  audioSettings?: SefariaAudioSettings;
}

export const SefariaSourceSheetsView: React.FC<SefariaSourceSheetsViewProps> = ({
  sheets,
  activeSheetId,
  onSelectSheet,
  onCreateSheet,
  onUpdateSheetMeta,
  onDeleteSheet,
  onAddNoteBlock,
  onUpdateNoteBlock,
  onMoveBlock,
  onDeleteBlock,
  onOpenSourceRef,
  paperTheme,
  onPlayAudioQueue,
  audioSnapshot,
  audioSettings,
}) => {
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [confirmDeleteSheetId, setConfirmDeleteSheetId] = useState<string | null>(null);

  const [newNoteText, setNewNoteText] = useState('');
  const [editingMeta, setEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingBlockText, setEditingBlockText] = useState('');
  const [copiedSheet, setCopiedSheet] = useState(false);

  const activeSheet = sheets.find((s) => s.id === activeSheetId) || null;

  const isDark = paperTheme === 'dark';
  const isSepia = paperTheme === 'sepia';

  const cardClass = isDark
    ? 'bg-[#221F1D] border-[#35312D] text-[#F2EDE6]'
    : isSepia
      ? 'bg-[#FAF3E6] border-[#DDD0B8] text-[#2B2118]'
      : 'bg-white border-[#E7E3DC] text-[#1C1917]';

  const subtleClass = isDark
    ? 'bg-[#191715] border-[#332F2B] text-[#E6DFD5]'
    : isSepia
      ? 'bg-[#F0E6D4] border-[#D9CCB4] text-[#2B2118]'
      : 'bg-[#F7F5F0] border-[#E7E3DC] text-[#1C1917]';

  const mutedText = isDark
    ? 'text-[#A8A095]'
    : isSepia
      ? 'text-[#73604B]'
      : 'text-[#6B655E]';

  const accentText = isDark ? 'text-[#7CB8F8]' : 'text-[#1E4E79]';
  const dividerClass = isDark
    ? 'border-[#332F2B]'
    : isSepia
      ? 'border-[#D9CCB4]'
      : 'border-[#E7E3DC]';

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    onCreateSheet(trimmed, newDesc.trim());
    setNewTitle('');
    setNewDesc('');
    setCreatingOpen(false);
  };

  const handleCopySheet = async (sheet: SefariaSourceSheet) => {
    try {
      await navigator.clipboard?.writeText(formatSourceSheetAsText(sheet));
      setCopiedSheet(true);
      window.setTimeout(() => setCopiedSheet(false), 2000);
    } catch {
      // ignore
    }
  };

  if (activeSheet) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Top Breadcrumb + Sheet Actions */}
        <div className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b ${dividerClass}`}>
          <button
            type="button"
            onClick={() => {
              onSelectSheet(null);
              setEditingMeta(false);
            }}
            className={`min-h-[38px] text-xs font-semibold hover:underline cursor-pointer ${accentText}`}
          >
            ← ყველა ფურცელი ({sheets.length})
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {onPlayAudioQueue && activeSheet.blocks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const queue: SefariaTtsPassage[] = activeSheet.blocks.map((blk, bIdx) => ({
                    id: `sheet:${activeSheet.id}:${blk.id}`,
                    ref: blk.ref || `sheet:${activeSheet.id}:${blk.id}`,
                    heRef: blk.heRef || '',
                    bookTitleKa: activeSheet.title,
                    sectionRef: activeSheet.id,
                    labelKa:
                      blk.kind === 'source'
                        ? localizeRefKa(blk.sourceTitleKa || blk.ref || '').fullKa || 'წყარო'
                        : `შენიშვნა #${bIdx + 1}`,
                    hebrewText: blk.hebrewText || '',
                    georgianText: blk.kind === 'note' ? blk.noteText : blk.georgianText,
                    sourceKind: 'sheet',
                  }));
                  onPlayAudioQueue(queue, 0, 'chapter');
                }}
                className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${cardClass}`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>აუდიო კითხვა</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleCopySheet(activeSheet)}
              className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${cardClass}`}
            >
              {copiedSheet ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedSheet ? 'დაკოპირდა' : 'ტექსტის კოპირება'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print?.()}
              className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${cardClass}`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>ბეჭდვა</span>
            </button>
          </div>
        </div>

        {/* Sheet Title & Description */}
        {editingMeta ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editTitle.trim()) return;
              onUpdateSheetMeta(activeSheet.id, editTitle.trim(), editDesc.trim());
              setEditingMeta(false);
            }}
            className={`rounded-xl border p-4 space-y-3 ${cardClass}`}
          >
            <input
              type="text"
              dir="auto"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className={`w-full min-h-[42px] px-3 rounded-lg border text-base font-bold outline-none ${subtleClass}`}
            />
            <textarea
              rows={2}
              dir="auto"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              placeholder="მოკლე აღწერა..."
              className={`w-full p-3 rounded-lg border text-sm outline-none resize-y ${subtleClass}`}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMeta(false)}
                className={`min-h-[38px] px-3.5 rounded-lg border text-xs font-semibold cursor-pointer ${cardClass}`}
              >
                გაუქმება
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-4 rounded-lg bg-[#1E4E79] text-white text-xs font-semibold cursor-pointer"
              >
                შენახვა
              </button>
            </div>
          </form>
        ) : (
          <header className="space-y-1.5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight leading-snug">
                {activeSheet.title}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditTitle(activeSheet.title);
                  setEditDesc(activeSheet.description);
                  setEditingMeta(true);
                }}
                aria-label="ფურცლის სათაურის რედაქტირება"
                className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 ${cardClass}`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">რედაქტირება</span>
              </button>
            </div>
            {activeSheet.description && (
              <p className={`text-sm leading-relaxed ${mutedText}`}>{activeSheet.description}</p>
            )}
            <p className={`text-xs tabular-nums ${mutedText}`}>
              {activeSheet.blocks.length} ჩანაწერი · განახლდა {activeSheet.updatedAt}
            </p>
          </header>
        )}

        {/* Sheet Content Blocks */}
        {activeSheet.blocks.length === 0 ? (
          <div className={`rounded-xl border border-dashed p-6 text-center space-y-2 ${subtleClass}`}>
            <p className="text-sm font-semibold">ეს ფურცელი ჯერ ცარიელია</p>
            <p className={`text-xs max-w-md mx-auto leading-relaxed ${mutedText}`}>
              დაამატეთ ციტატები პირდაპირ წამკითხველიდან („ფურცელში“) ან ჩაწერეთ საკუთარი შენიშვნა ქვემოთ.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {activeSheet.blocks.map((block, idx) => {
              const isEditingThis = editingBlockId === block.id;
              const blockAudioId = `sheet:${activeSheet.id}:${block.id}`;
              const isAudioActive = Boolean(
                audioSnapshot?.isOpen && audioSnapshot.currentPassage?.id === blockAudioId,
              );
              const isAudioPlaying = isAudioActive && audioSnapshot?.status === 'playing';
              const activeLang = audioSnapshot?.activeLanguage;

              return (
                <article
                  key={block.id}
                  data-sefaria-sheet-block="true"
                  data-sefaria-audio-passage={block.ref || blockAudioId}
                  data-sefaria-audio-book={activeSheet.title}
                  data-sefaria-audio-he={block.hebrewText || ''}
                  data-sefaria-audio-ka={
                    block.kind === 'note' ? block.noteText || '' : block.georgianText || ''
                  }
                  data-sefaria-audio-heref={block.heRef || ''}
                  data-sefaria-audio-kind="sheet"
                  className={`rounded-xl border p-4 space-y-2.5 ${cardClass} ${
                    isAudioActive ? 'ring-1 ring-amber-400/75' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {block.kind === 'source' ? (
                        <button
                          type="button"
                          onClick={() => block.ref && onOpenSourceRef(block.ref)}
                          className={`text-xs font-bold hover:underline inline-flex items-center gap-1 cursor-pointer text-left ${accentText}`}
                        >
                          <span>
                            {localizeRefKa(block.sourceTitleKa || block.ref || '').fullKa || 'წყარო'}
                          </span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </button>
                      ) : (
                        <span className={`text-xs font-semibold ${mutedText}`}>
                          პირადი შენიშვნა #{idx + 1}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onPlayAudioQueue && !isEditingThis && (
                        <button
                          type="button"
                          onClick={() => {
                            const queue: SefariaTtsPassage[] = activeSheet.blocks.map((blk, bIdx) => ({
                              id: `sheet:${activeSheet.id}:${blk.id}`,
                              ref: blk.ref || `sheet:${activeSheet.id}:${blk.id}`,
                              heRef: blk.heRef || '',
                              bookTitleKa: activeSheet.title,
                              sectionRef: activeSheet.id,
                              labelKa:
                                blk.kind === 'source'
                                  ? localizeRefKa(blk.sourceTitleKa || blk.ref || '').fullKa || 'წყარო'
                                  : `შენიშვნა #${bIdx + 1}`,
                              hebrewText: blk.hebrewText || '',
                              georgianText: blk.kind === 'note' ? blk.noteText : blk.georgianText,
                              sourceKind: 'sheet',
                            }));
                            onPlayAudioQueue(queue, idx, 'chapter');
                          }}
                          aria-label="ბლოკის აუდიო კითხვა"
                          className={`min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer ${
                            isAudioActive ? 'text-amber-500' : accentText
                          }`}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveBlock(activeSheet.id, block.id, 'up')}
                        aria-label="ზემოთ გადატანა"
                        className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeSheet.blocks.length - 1}
                        onClick={() => onMoveBlock(activeSheet.id, block.id, 'down')}
                        aria-label="ქვემოთ გადატანა"
                        className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {block.kind === 'note' && !isEditingThis && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBlockId(block.id);
                            setEditingBlockText(block.noteText || '');
                          }}
                          aria-label="შენიშვნის რედაქტირება"
                          className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteBlock(activeSheet.id, block.id)}
                        aria-label="ბლოკის წაშლა"
                        className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {block.kind === 'source' ? (
                    <div className="space-y-2">
                      {block.hebrewText && (
                        <p
                          dir="rtl"
                          lang="he"
                          className="font-serif text-base leading-[1.85] text-right break-words"
                        >
                          <SefariaAudioHighlightText
                            text={block.hebrewText}
                            lang="he"
                            active={isAudioActive && activeLang === 'he'}
                            isPlaying={isAudioPlaying}
                            activeWordIndex={audioSnapshot?.activeWordIndex ?? -1}
                            activeSentenceIndex={audioSnapshot?.activeSentenceIndex ?? -1}
                            highlightWord={audioSettings?.highlightWord ?? true}
                            highlightSentence={audioSettings?.highlightSentence ?? true}
                            autoScroll={audioSettings?.autoScroll ?? true}
                            spokenText={audioSnapshot?.spokenText}
                            isDarkTheme={isDark}
                          />
                        </p>
                      )}
                      {block.georgianText && (
                        <p
                          dir="ltr"
                          lang="ka"
                          className={`text-sm leading-relaxed pt-2 border-t ${dividerClass}`}
                        >
                          <SefariaAudioHighlightText
                            text={block.georgianText}
                            lang="ka"
                            active={isAudioActive && activeLang === 'ka'}
                            isPlaying={isAudioPlaying}
                            activeWordIndex={audioSnapshot?.activeWordIndex ?? -1}
                            activeSentenceIndex={audioSnapshot?.activeSentenceIndex ?? -1}
                            highlightWord={audioSettings?.highlightWord ?? true}
                            highlightSentence={audioSettings?.highlightSentence ?? true}
                            autoScroll={audioSettings?.autoScroll ?? true}
                            spokenText={audioSnapshot?.spokenText}
                            isDarkTheme={isDark}
                          />
                        </p>
                      )}
                    </div>
                  ) : isEditingThis ? (
                    <div className="space-y-2">
                      <textarea
                        rows={3}
                        dir="auto"
                        value={editingBlockText}
                        onChange={(e) => setEditingBlockText(e.target.value)}
                        className={`w-full p-2.5 rounded-lg border text-sm outline-none resize-y ${subtleClass}`}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingBlockId(null)}
                          className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${cardClass}`}
                        >
                          გაუქმება
                        </button>
                        <button
                          type="button"
                          disabled={!editingBlockText.trim()}
                          onClick={() => {
                            onUpdateNoteBlock(activeSheet.id, block.id, editingBlockText.trim());
                            setEditingBlockId(null);
                          }}
                          className="min-h-[36px] px-3.5 rounded-lg bg-[#1E4E79] text-white disabled:opacity-45 text-xs font-semibold cursor-pointer"
                        >
                          შენახვა
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p
                      dir="auto"
                      className="text-sm leading-relaxed whitespace-pre-wrap break-words"
                    >
                      <SefariaAudioHighlightText
                        text={block.noteText || ''}
                        lang="ka"
                        active={isAudioActive}
                        isPlaying={isAudioPlaying}
                        activeWordIndex={audioSnapshot?.activeWordIndex ?? -1}
                        activeSentenceIndex={audioSnapshot?.activeSentenceIndex ?? -1}
                        highlightWord={audioSettings?.highlightWord ?? true}
                        highlightSentence={audioSettings?.highlightSentence ?? true}
                        autoScroll={audioSettings?.autoScroll ?? true}
                        spokenText={audioSnapshot?.spokenText}
                        isDarkTheme={isDark}
                      />
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Add Freeform Note Block to Sheet */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = newNoteText.trim();
            if (!trimmed) return;
            onAddNoteBlock(activeSheet.id, trimmed);
            setNewNoteText('');
          }}
          className={`rounded-xl border p-4 space-y-2.5 ${subtleClass}`}
        >
          <label htmlFor="sefaria-sheet-note-input" className="block text-xs font-bold">
            ახალი შენიშვნის ან კითხვის დამატება ფურცელში
          </label>
          <textarea
            id="sefaria-sheet-note-input"
            rows={3}
            dir="auto"
            value={newNoteText}
            onChange={(e) => setNewNoteText(e.target.value)}
            placeholder="დაწერეთ კომენტარი, გაკვეთილის თეზისი ან შეჯამება..."
            className={`w-full p-3 rounded-lg border text-base sm:text-sm outline-none resize-y ${cardClass}`}
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!newNoteText.trim()}
              className="min-h-[40px] px-4 rounded-lg bg-[#1E4E79] hover:bg-[#173D5F] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>შენიშვნის დამატება</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Sheets Directory View
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b ${dividerClass}`}>
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
            წყაროების ფურცლები
          </h2>
          <p className={`text-xs sm:text-sm mt-1 ${mutedText}`}>
            შეაგროვეთ თანახის, თალმუდისა და კომენტატორების ციტატები ერთიან სასწავლო დოკუმენტში.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreatingOpen((v) => !v)}
          className="min-h-[42px] px-4 rounded-lg bg-[#1E4E79] hover:bg-[#173D5F] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-center"
        >
          <Plus className="w-4 h-4" />
          <span>ახალი ფურცელი</span>
        </button>
      </div>

      {creatingOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className={`rounded-xl border p-4 space-y-3 ${cardClass}`}
        >
          <div className="space-y-1">
            <label htmlFor="new-sheet-title-input" className="block text-xs font-semibold">
              ფურცლის სათაური
            </label>
            <input
              id="new-sheet-title-input"
              type="text"
              dir="auto"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="მაგ: კვირის ფარაშა — სიყვარული და სამართლიანობა"
              className={`w-full min-h-[42px] px-3 rounded-lg border text-base sm:text-sm outline-none ${subtleClass}`}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="new-sheet-desc-input" className="block text-xs font-semibold">
              მოკლე აღწერა (არასავალდებულო)
            </label>
            <textarea
              id="new-sheet-desc-input"
              rows={2}
              dir="auto"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="თემის მოკლე მიმოხილვა..."
              className={`w-full p-3 rounded-lg border text-base sm:text-sm outline-none resize-y ${subtleClass}`}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreatingOpen(false)}
              className={`min-h-[40px] px-4 rounded-lg border text-xs font-semibold cursor-pointer ${cardClass}`}
            >
              გაუქმება
            </button>
            <button
              type="submit"
              disabled={!newTitle.trim()}
              className="min-h-[40px] px-4 rounded-lg bg-[#1E4E79] hover:bg-[#173D5F] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
            >
              ფურცლის შექმნა
            </button>
          </div>
        </form>
      )}

      {sheets.length === 0 ? (
        <div className={`rounded-xl border border-dashed p-8 text-center space-y-3 ${subtleClass}`}>
          <FileText className={`w-7 h-7 mx-auto opacity-55 ${accentText}`} />
          <p className="text-sm font-semibold">წყაროების ფურცლები ჯერ არ გაქვთ შექმნილი</p>
          <p className={`text-xs max-w-md mx-auto leading-relaxed ${mutedText}`}>
            შექმენით პირველი სასწავლო ფურცელი ან ნებისმიერი ტექსტის კითხვისას დააჭირეთ სტრიქონს და აირჩიეთ „ფურცელში“.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sheets.map((sheet) => {
            const isConfirming = confirmDeleteSheetId === sheet.id;
            return (
              <article
                key={sheet.id}
                data-sefaria-sheet-card="true"
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${cardClass}`}
              >
                <div className="space-y-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectSheet(sheet.id)}
                    className="text-base font-bold text-left hover:underline cursor-pointer break-words"
                  >
                    {sheet.title}
                  </button>
                  {sheet.description && (
                    <p className={`text-xs line-clamp-2 leading-relaxed ${mutedText}`}>
                      {sheet.description}
                    </p>
                  )}
                  <p className={`text-xs tabular-nums ${mutedText}`}>
                    {sheet.blocks.length} ჩანაწერი · {sheet.updatedAt}
                  </p>
                </div>

                <div className={`flex items-center justify-between gap-2 pt-2.5 border-t ${dividerClass}`}>
                  <button
                    type="button"
                    onClick={() => onSelectSheet(sheet.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 ${accentText}`}
                  >
                    გახსნა და რედაქტირება
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteSheet(sheet.id);
                          setConfirmDeleteSheetId(null);
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                      >
                        წაშლა
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSheetId(null)}
                        className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${cardClass}`}
                      >
                        არა
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSheetId(sheet.id)}
                      aria-label="ფურცლის წაშლა"
                      className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
