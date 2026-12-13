// @ts-nocheck
import React, { useState, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Search,
  Sparkles,
  Scale,
  Compass,
  Clock,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  ArrowUpRight,
  Layers,
  Filter,
} from 'lucide-react';
import { WindowsWindowControls } from './WindowsWindowControls';
import { SearchableSelect } from './SearchableSelect';
import { SacredBookItem, numberToHebrewGematria } from '../data/tanakhAndHalakhaData';
import {
  YalkutChelekId,
  YalkutTopicCategoryId,
  YALKUT_YOSEF_KITZUR_BOOKS,
  YALKUT_YOSEF_CHELEK_TABS,
  YALKUT_YOSEF_TOPIC_CATEGORIES,
  YALKUT_SMART_QUICK_QUESTIONS,
  YALKUT_YOSEF_CURATED_SIMANIM,
  getRecommendedYalkutSimanByCurrentHour,
  getOrBuildYalkutYosefSiman,
  YalkutCuratedSiman,
} from '../data/yalkutYosefKitzurData';

interface YalkutYosefKitzurSmartHubProps {
  isDark: boolean;
  currentBook: SacredBookItem;
  selectedChapter: number;
  onSelectBookAndSiman: (bookId: string, simanNum: number) => void;
  onNavigateToTalmudDaf?: (tractateId: string, dafId: string, sectionId?: string) => void;
  onOpenDailyTwoHalakhot?: () => void;
  showClassicDafBelow: boolean;
  onToggleShowClassicDafBelow: (show: boolean) => void;
}

export const YalkutYosefKitzurSmartHub: React.FC<YalkutYosefKitzurSmartHubProps> = ({
  isDark,
  currentBook,
  selectedChapter,
  onSelectBookAndSiman,
  onNavigateToTalmudDaf,
  onOpenDailyTwoHalakhot,
  showClassicDafBelow,
  onToggleShowClassicDafBelow,
}) => {
  const [selectedChelek, setSelectedChelek] = useState<YalkutChelekId | 'all'>('all');
  const [selectedTopicId, setSelectedTopicId] = useState<YalkutTopicCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [directSimanInput, setDirectSimanInput] = useState<string>(String(selectedChapter));
  const [isSmartHubMinimized, setIsSmartHubMinimized] = useState(false);
  const [isSmartHubMaximized, setIsSmartHubMaximized] = useState(false);
  const [isSimanCardMinimized, setIsSimanCardMinimized] = useState(false);
  const [isSimanCardMaximized, setIsSimanCardMaximized] = useState(false);
  const [expandedSeifIndex, setExpandedSeifIndex] = useState<number | null>(null);

  const recommendedSiman = useMemo(() => getRecommendedYalkutSimanByCurrentHour(), []);

  const activeSimanData: YalkutCuratedSiman = useMemo(
    () => getOrBuildYalkutYosefSiman(currentBook, selectedChapter),
    [currentBook, selectedChapter]
  );

  const filteredCuratedSimanim = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return YALKUT_YOSEF_CURATED_SIMANIM.filter((item) => {
      if (selectedChelek !== 'all' && item.chelekId !== selectedChelek) return false;
      if (selectedTopicId !== 'all' && item.topicCategoryId !== selectedTopicId) return false;
      if (!q) return true;
      const hay = [
        item.titleHe,
        item.titleKa,
        item.summaryKa,
        item.simanHe,
        String(item.simanNum),
        ...item.keywords,
        ...item.seifim.map((s) => `${s.titleKa} ${s.hebrewText} ${s.translationKa} ${s.halakhaLemaasehKa}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [selectedChelek, selectedTopicId, searchQuery]);

  const handleJumpToCuratedSiman = (siman: YalkutCuratedSiman) => {
    setDirectSimanInput(String(siman.simanNum));
    onSelectBookAndSiman(siman.bookId, siman.simanNum);
  };

  const handleDirectSimanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(directSimanInput.trim(), 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      const maxCh = currentBook.chaptersCount || 697;
      const clamped = Math.min(maxCh, Math.max(1, parsed));
      let targetBookId = currentBook.id;
      if (currentBook.id.startsWith('Yalkut_Yosef_Kitzur_OC')) {
        if (clamped <= 241) targetBookId = 'Yalkut_Yosef_Kitzur_OC_1';
        else if (clamped <= 428) targetBookId = 'Yalkut_Yosef_Kitzur_OC_2';
        else targetBookId = 'Yalkut_Yosef_Kitzur_OC_3';
      }
      onSelectBookAndSiman(targetBookId, clamped);
    }
  };

  return (
    <div
      data-crystal-dark={isDark ? 'true' : 'false'}
      className={`${isDark ? 'dark ' : ''}${
        isSmartHubMaximized ? 'fixed inset-2 z-[165] overflow-y-auto' : 'w-full'
      } rounded-2xl crystal-window-shell transition-all duration-300 overflow-hidden ${
        isDark ? 'text-slate-100' : 'text-[#202430]'
      }`}
    >
      {/* TOP ROYAL HEADER FOR YALKUT YOSEF - KITZUR SHULCHAN ARUCH */}
      <div className="px-3.5 py-3 crystal-window-header flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 via-amber-500 to-amber-600 text-[#161921] flex items-center justify-center font-serif font-black text-base shadow-sm shrink-0 border border-amber-200/80">
            י״י
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                dir="rtl"
                className={`font-serif text-base sm:text-lg font-black tracking-wide ${
                  isDark ? 'text-amber-300' : 'text-amber-800'
                }`}
              >
                ילקוט יוסף - קיצור שולחן ערוך
              </span>
              <span className={`text-xs sm:text-sm font-extrabold ${isDark ? 'text-slate-100' : 'text-[#202430]'}`}>
                • იალკუტ იოსეფი - კიცურ შულხან არუხი
              </span>
              <span
                className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${
                  isDark
                    ? 'bg-amber-400/15 border-amber-300/40 text-amber-200'
                    : 'bg-amber-600/10 border-amber-400/40 text-amber-800'
                }`}
              >
                ჭკვიანი ნავიგაცია
              </span>
            </div>
            <p className={`text-[11px] truncate ${isDark ? 'text-amber-200/75' : 'text-amber-900/70'}`}>
              მარან რაბი ოვადია იოსეფისა (זצוק״ל) და რიშონ ლეციონ რაბი იცხაკ იოსეფის (שליט״א) პრაქტიკული ჰალახის კოდექსი
            </p>
          </div>
        </div>

        {/* Time-of-Day Smart Halakha Recommender + Daily 2 Halakhot + View Mode Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenDailyTwoHalakhot && (
            <button
              type="button"
              data-raw-btn="true"
              data-flat-btn="true"
              onClick={onOpenDailyTwoHalakhot}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/60 flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap"
              title="ყოველდღიური ორი ჰალახის ეკრანზე გადასვლა (שתי הלכות בכל יום)"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>ყოველდღიური 2 ჰალახა</span>
              <span dir="rtl" className="font-serif font-black">
                (ב׳ הלכות)
              </span>
            </button>
          )}

          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={() => handleJumpToCuratedSiman(recommendedSiman)}
            className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-[#161921] border border-amber-200/80 flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap"
            title="დღისა და საათის შესაბამისი ჰალახის მყისიერი გახსნა"
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>დღის ჰალახა:</span>
            <span dir="rtl" className="font-serif font-black">
              {recommendedSiman.simanHe}
            </span>
          </button>

          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={() => onToggleShowClassicDafBelow(!showClassicDafBelow)}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border flex items-center gap-1 cursor-pointer transition-all whitespace-nowrap ${
              showClassicDafBelow
                ? isDark
                  ? 'bg-amber-600/25 text-amber-100 border-amber-300/50'
                  : 'bg-amber-600 text-white border-amber-500'
                : isDark
                  ? 'bg-[#1B1F29]/80 text-amber-100 border-amber-300/30 hover:bg-amber-400/20'
                  : 'bg-white/90 text-[#202430] border-amber-300/75 hover:bg-amber-100'
            }`}
            title="კლასიკური დაფის (צורת הדף) ჩვენება ან დამალვა ჭკვიანი ნავიგატორის ქვემოთ"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>{showClassicDafBelow ? 'צורת הדף: ჩართ.' : 'צורת הדף: გამორთ.'}</span>
          </button>

          <WindowsWindowControls
            isMinimized={isSmartHubMinimized}
            onToggleMinimize={() => setIsSmartHubMinimized((v) => !v)}
            isMaximized={isSmartHubMaximized}
            onToggleMaximize={() => setIsSmartHubMaximized((v) => !v)}
            isFullScreen={isSmartHubMaximized}
            onToggleFullScreen={() => setIsSmartHubMaximized((v) => !v)}
            isDark={isDark}
            size="sm"
          />
        </div>
      </div>

      <AnimatePresence initial={false}>
        {!isSmartHubMinimized && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="p-3 sm:p-4 space-y-3.5">
              {/* 1) 4-CHELEK SMART TABS (אורח חיים • יורה דעה • אבן העזר • חושן משפט) */}
              <div className="flex flex-wrap items-center gap-1.5">
                {YALKUT_YOSEF_CHELEK_TABS.map((tab) => {
                  const isActive = selectedChelek === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => {
                        setSelectedChelek(tab.id);
                        setSelectedTopicId('all');
                        if (tab.id !== 'all') {
                          const firstMatchingSiman = YALKUT_YOSEF_CURATED_SIMANIM.find(
                            (s) => s.chelekId === tab.id
                          );
                          onSelectBookAndSiman(
                            tab.defaultBookId,
                            firstMatchingSiman ? firstMatchingSiman.simanNum : 1
                          );
                        }
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-extrabold border flex items-center gap-2 cursor-pointer transition-all whitespace-nowrap ${
                        isActive
                          ? isDark
                            ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-[#161921] border-amber-200/80 shadow-xs'
                            : 'bg-gradient-to-b from-amber-600 to-amber-700 text-white border-amber-400/70 shadow-xs'
                          : isDark
                            ? 'bg-[#1B1F29]/80 hover:bg-amber-400/20 border-amber-300/25 text-amber-100'
                            : 'bg-white/90 hover:bg-amber-100 border-amber-300/75 text-[#202430]'
                      }`}
                    >
                      <span
                        dir="rtl"
                        className={`font-serif text-xs sm:text-sm font-black px-1.5 py-0.5 rounded ${
                          isActive
                            ? isDark
                              ? 'bg-[#161921]/15 text-[#161921]'
                              : 'bg-white/20 text-white'
                            : isDark
                              ? 'bg-amber-400/15 text-amber-300'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {tab.labelHe}
                      </span>
                      <span>{tab.labelKa}</span>
                    </button>
                  );
                })}
              </div>

              {/* 2) SMART SEARCH + DIRECT SIMAN JUMPER + VOLUME SELECTOR */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                {/* Search Input */}
                <div className="lg:col-span-6 relative">
                  <Search
                    className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isDark ? 'text-amber-300' : 'text-amber-600'
                    }`}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ჭკვიანი ძიება იალკუტ იოსეფში: სიმანი (89, 263), თემა (ხორცი და რძე, თფილინი, შაბათი, מוקצה)..."
                    className={`w-full pl-9 pr-20 py-2.5 rounded-xl text-xs sm:text-sm font-bold crystal-window-trough outline-none transition-all ${
                      isDark
                        ? 'text-slate-100 placeholder:text-amber-200/45 focus:ring-2 focus:ring-amber-400/35'
                        : 'text-[#202430] placeholder:text-amber-900/45 focus:ring-2 focus:ring-amber-500/25'
                    }`}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => setSearchQuery('')}
                      className={`absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                        isDark
                          ? 'bg-amber-400/20 text-amber-300 hover:bg-amber-400/30'
                          : 'bg-amber-600/15 text-amber-800 hover:bg-amber-600/25'
                      }`}
                    >
                      გასუფთავება
                    </button>
                  )}
                </div>

                {/* Volume / Chelek Book Selector */}
                <div className="lg:col-span-3">
                  <SearchableSelect
                    value={currentBook.id}
                    onChange={(val) => onSelectBookAndSiman(val, 1)}
                    options={YALKUT_YOSEF_KITZUR_BOOKS.map((b) => ({
                      value: b.id,
                      badgeHe: b.nameHe,
                      label: `${b.nameHe} — ${b.subGroupKa}`,
                    }))}
                    variant="crystal"
                    inlineDropdown
                    compact
                    isDark={isDark}
                    searchPlaceholder="აირჩიეთ ტომი..."
                  />
                </div>

                {/* Direct Siman Jumper */}
                <form
                  onSubmit={handleDirectSimanSubmit}
                  className="lg:col-span-3 flex items-center gap-1.5"
                >
                  <div className="flex-1 flex items-center rounded-xl crystal-window-trough px-2.5 py-1.5">
                    <span className="text-[11px] font-extrabold opacity-75 mr-1.5 shrink-0">
                      სიმანი (סימן):
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={currentBook.chaptersCount || 697}
                      value={directSimanInput}
                      onChange={(e) => setDirectSimanInput(e.target.value)}
                      className="w-full text-xs sm:text-sm font-black bg-transparent outline-none text-center"
                    />
                    <span
                      dir="rtl"
                      className={`font-serif text-xs font-black shrink-0 ml-1 ${
                        isDark ? 'text-amber-300' : 'text-amber-700'
                      }`}
                    >
                      {numberToHebrewGematria(parseInt(directSimanInput, 10) || selectedChapter)}
                    </span>
                  </div>
                  <button
                    type="submit"
                    data-raw-btn="true"
                    data-flat-btn="true"
                    className={`px-3 py-2.5 rounded-xl text-xs font-extrabold border cursor-pointer shrink-0 transition-all ${
                      isDark
                        ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-[#161921] border-amber-200/80'
                        : 'bg-gradient-to-b from-amber-600 to-amber-700 text-white border-amber-400/70'
                    }`}
                  >
                    გადასვლა
                  </button>
                </form>
              </div>

              {/* 3) SMART QUICK HALAKHA QUESTION PILLS */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold opacity-85">
                  <Sparkles className={`w-3.5 h-3.5 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                  <span>სწრაფი ჰალახური კითხვები და ყველაზე ხშირი სიმანები:</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {YALKUT_SMART_QUICK_QUESTIONS.map((qItem) => {
                    const isCurrent =
                      currentBook.id === qItem.bookId && selectedChapter === qItem.simanNum;
                    return (
                      <button
                        key={qItem.id}
                        type="button"
                        data-raw-btn="true"
                        data-flat-btn="true"
                        onClick={() => {
                          setDirectSimanInput(String(qItem.simanNum));
                          onSelectBookAndSiman(qItem.bookId, qItem.simanNum);
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border flex items-center gap-1.5 cursor-pointer transition-all ${
                          isCurrent
                            ? isDark
                              ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-[#161921] border-amber-200/80'
                              : 'bg-gradient-to-b from-amber-600 to-amber-700 text-white border-amber-400/70'
                            : isDark
                              ? 'bg-[#1B1F29]/80 hover:bg-amber-400/20 border-amber-300/25 text-amber-100'
                              : 'bg-white/90 hover:bg-amber-100 border-amber-300/75 text-[#202430]'
                        }`}
                      >
                        <span>{qItem.icon}</span>
                        <span>{qItem.labelKa}</span>
                        <span
                          dir="rtl"
                          className={`font-serif text-[10px] font-black px-1.5 py-0.2 rounded ${
                            isCurrent
                              ? isDark
                                ? 'bg-[#161921]/15 text-[#161921]'
                                : 'bg-white/20 text-white'
                              : isDark
                                ? 'bg-amber-400/15 text-amber-300'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {qItem.labelHe.split('•')[0].trim()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4) 8-CATEGORY SMART TOPIC TREE */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-1.5 pt-1">
                {YALKUT_YOSEF_TOPIC_CATEGORIES.map((cat) => {
                  const isSelected = selectedTopicId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-raw-btn="true"
                      data-flat-btn="true"
                      onClick={() => {
                        setSelectedTopicId(cat.id);
                        if (cat.chelekId !== 'all') {
                          setSelectedChelek(cat.chelekId);
                        }
                        const firstInTopic = YALKUT_YOSEF_CURATED_SIMANIM.find(
                          (s) => cat.id === 'all' || s.topicCategoryId === cat.id
                        );
                        if (firstInTopic) {
                          handleJumpToCuratedSiman(firstInTopic);
                        }
                      }}
                      className={`p-2 rounded-xl border text-left flex flex-col justify-between gap-1 cursor-pointer transition-all ${
                        isSelected
                          ? isDark
                            ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-[#161921] border-amber-200/80 shadow-sm'
                            : 'bg-gradient-to-b from-amber-600 to-amber-700 text-white border-amber-400/70 shadow-sm'
                          : isDark
                            ? 'bg-[#1B1F29]/75 hover:bg-amber-400/20 border-amber-300/25 text-amber-100'
                            : 'bg-white/90 hover:bg-amber-100 border-amber-200/85 text-[#202430]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm">{cat.icon}</span>
                        <span
                          dir="rtl"
                          className={`font-serif text-[10px] font-black px-1.5 py-0.2 rounded ${
                            isSelected
                              ? isDark
                                ? 'bg-[#161921]/15 text-[#161921]'
                                : 'bg-white/20 text-white'
                              : isDark
                                ? 'bg-amber-400/15 text-amber-300'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {cat.simanimRangeHe}
                        </span>
                      </div>
                      <div className="text-[11px] font-extrabold leading-tight line-clamp-2">
                        {cat.titleKa}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 5) CURATED SIMANIM STRIP + ACTIVE SIMAN SMART HALAKHA EXPLORER */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
                {/* Left Column: Matching Simanim List */}
                <div
                  className={`lg:col-span-4 rounded-2xl border p-2.5 flex flex-col gap-2 max-h-[430px] overflow-y-auto ${
                    isDark
                      ? 'bg-[#081733]/90 border-amber-300/25'
                      : 'bg-white/95 border-amber-200/85'
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-2 pb-1.5 border-b ${
                      isDark ? 'border-amber-300/20' : 'border-amber-200/75'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Compass className={`w-4 h-4 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                      <span>სიმანების ჭკვიანი სარჩევი ({filteredCuratedSimanim.length})</span>
                    </div>
                    <span
                      dir="rtl"
                      className={`font-serif text-xs font-bold ${isDark ? 'text-amber-300' : 'text-amber-700'}`}
                    >
                      סימנים נבחרים
                    </span>
                  </div>

                  {filteredCuratedSimanim.length === 0 ? (
                    <div className="p-4 text-center text-xs opacity-75">
                      ამ ფილტრით სიმანი ვერ მოიძებნა. სცადეთ სხვა საძიებო სიტყვა ან აირჩიეთ „ყველა თემა“.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {filteredCuratedSimanim.map((simItem) => {
                        const isSelected =
                          simItem.simanNum === selectedChapter &&
                          simItem.chelekId === activeSimanData.chelekId;
                        return (
                          <button
                            key={simItem.id}
                            type="button"
                            data-raw-btn="true"
                            data-flat-btn="true"
                            onClick={() => handleJumpToCuratedSiman(simItem)}
                            className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between gap-2 ${
                              isSelected
                                ? isDark
                                  ? 'bg-amber-400/15 border-amber-300/70 shadow-xs'
                                  : 'bg-amber-50 border-amber-500/75 shadow-xs'
                                : isDark
                                  ? 'bg-[#1B1F29]/75 hover:bg-amber-400/15 border-amber-300/20'
                                  : 'bg-slate-50/90 hover:bg-amber-50/80 border-amber-200/75'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  dir="rtl"
                                  className={`font-serif text-xs font-black px-2 py-0.5 rounded ${
                                    isDark
                                      ? 'bg-amber-400 text-[#161921]'
                                      : 'bg-amber-600 text-white'
                                  }`}
                                >
                                  {simItem.simanHe}
                                </span>
                                <span
                                  dir="rtl"
                                  className={`font-serif text-xs font-bold truncate ${
                                    isDark ? 'text-amber-300' : 'text-amber-700'
                                  }`}
                                >
                                  {simItem.titleHe}
                                </span>
                              </div>
                              <p className="text-xs font-extrabold mt-1 leading-snug">
                                {simItem.titleKa}
                              </p>
                              <p className="text-[11px] opacity-75 line-clamp-1 mt-0.5">
                                {simItem.summaryKa}
                              </p>
                            </div>
                            <ChevronRight
                              className={`w-4 h-4 shrink-0 mt-1 ${
                                isDark ? 'text-amber-400' : 'text-amber-600'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right Column: Active Siman Interactive Halakha & Se'ifim Breakdown */}
                <div
                  className={`${
                    isSimanCardMaximized ? 'fixed inset-2 z-[170] overflow-y-auto' : 'lg:col-span-8'
                  } rounded-2xl border p-3 sm:p-4 flex flex-col gap-3 ${
                    isDark
                      ? 'bg-[#081733]/95 border-amber-300/25'
                      : 'bg-white/95 border-amber-200/85'
                  }`}
                >
                  <div
                    className={`flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b ${
                      isDark ? 'border-amber-300/20' : 'border-amber-200/75'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            const prevSim = Math.max(1, selectedChapter - 1);
                            setDirectSimanInput(String(prevSim));
                            onSelectBookAndSiman(currentBook.id, prevSim);
                          }}
                          className={`h-7 px-2 rounded-lg border text-[10.5px] font-extrabold flex items-center gap-0.5 cursor-pointer transition-all ${
                            isDark
                              ? 'bg-[#1B1F29]/80 border-amber-300/30 hover:bg-amber-400/20 text-amber-100'
                              : 'bg-white border-amber-300/75 hover:bg-amber-100 text-[#202430]'
                          }`}
                          title="წინა სიმანი"
                        >
                          <ChevronRight className={`w-3.5 h-3.5 ${isDark ? 'text-amber-300' : 'text-amber-600'}`} />
                          <span>წინა</span>
                        </button>
                        <span
                          dir="rtl"
                          className={`font-serif text-sm sm:text-base font-black px-2.5 py-0.5 rounded-lg shadow-xs ${
                            isDark
                              ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-[#161921]'
                              : 'bg-gradient-to-b from-amber-600 to-amber-700 text-white'
                          }`}
                        >
                          {activeSimanData.simanHe}
                        </span>
                        <button
                          type="button"
                          data-raw-btn="true"
                          data-flat-btn="true"
                          onClick={() => {
                            const nextSim = Math.min(
                              currentBook.chaptersCount || 697,
                              selectedChapter + 1
                            );
                            setDirectSimanInput(String(nextSim));
                            onSelectBookAndSiman(currentBook.id, nextSim);
                          }}
                          className={`h-7 px-2 rounded-lg border text-[10.5px] font-extrabold flex items-center gap-0.5 cursor-pointer transition-all ${
                            isDark
                              ? 'bg-[#1B1F29]/80 border-amber-300/30 hover:bg-amber-400/20 text-amber-100'
                              : 'bg-white border-amber-300/75 hover:bg-amber-100 text-[#202430]'
                          }`}
                          title="შემდეგი სიმანი"
                        >
                          <span>შემდეგი</span>
                          <ChevronLeft className={`w-3.5 h-3.5 ${isDark ? 'text-amber-300' : 'text-amber-600'}`} />
                        </button>
                        <h3
                          dir="rtl"
                          className={`font-serif text-base sm:text-lg font-black ${
                            isDark ? 'text-amber-300' : 'text-amber-800'
                          }`}
                        >
                          {activeSimanData.titleHe}
                        </h3>
                      </div>
                      <h4 className="text-sm sm:text-base font-extrabold mt-1">
                        {activeSimanData.titleKa}
                      </h4>
                      <p className="text-xs opacity-85 mt-0.5 leading-relaxed">
                        {activeSimanData.summaryKa}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="hidden sm:flex px-2.5 py-1 rounded-xl text-[11px] font-extrabold bg-emerald-600/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>הלכה למעשה • პრაქტიკული პსაკი</span>
                      </span>
                      <WindowsWindowControls
                        isMinimized={isSimanCardMinimized}
                        onToggleMinimize={() => setIsSimanCardMinimized((v) => !v)}
                        isMaximized={isSimanCardMaximized}
                        onToggleMaximize={() => setIsSimanCardMaximized((v) => !v)}
                        isFullScreen={isSimanCardMaximized}
                        onToggleFullScreen={() => setIsSimanCardMaximized((v) => !v)}
                        isDark={isDark}
                        size="sm"
                      />
                    </div>
                  </div>

                  {/* Se'ifim Cards */}
                  {!isSimanCardMinimized && (
                  <div className="space-y-2.5">
                    {activeSimanData.seifim.map((seif, idx) => {
                      const isExpanded = expandedSeifIndex === null || expandedSeifIndex === idx;
                      return (
                        <div
                          key={`${activeSimanData.id}-seif-${seif.seifNum}`}
                          className={`rounded-xl border p-3 transition-all ${
                            isDark
                              ? 'bg-[#1B1F29]/80 border-amber-300/25'
                              : 'bg-amber-50/55 border-amber-200/85'
                          }`}
                        >
                          <div
                            onClick={() =>
                              setExpandedSeifIndex((prev) => (prev === idx ? null : idx))
                            }
                            className="flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                dir="rtl"
                                className={`font-serif text-xs font-black px-2 py-0.5 rounded ${
                                  isDark
                                    ? 'bg-amber-400/20 text-amber-300 border border-amber-300/30'
                                    : 'bg-amber-600 text-white'
                                }`}
                              >
                                {seif.seifHe}
                              </span>
                              <span className="text-xs sm:text-sm font-extrabold">
                                {seif.titleKa}
                              </span>
                            </div>
                            <span
                              className={`text-[11px] font-bold ${
                                isDark ? 'text-amber-300' : 'text-amber-700'
                              }`}
                            >
                              {isExpanded ? 'სრულად ჩანს' : 'გაშლა'}
                            </span>
                          </div>

                          {isExpanded && (
                            <div className="mt-2.5 space-y-2.5">
                              {/* Original Hebrew Text from Kitzur Shulchan Aruch Yalkut Yosef */}
                              <div
                                dir="rtl"
                                className={`p-2.5 rounded-xl font-serif text-base sm:text-lg leading-relaxed border ${
                                  isDark
                                    ? 'bg-[#061229] border-amber-300/20 text-slate-100'
                                    : 'bg-white border-amber-200/85 text-[#0B1324]'
                                }`}
                              >
                                {seif.hebrewText}
                              </div>

                              {/* Georgian Translation */}
                              <div className="text-xs sm:text-sm leading-relaxed font-medium">
                                <span
                                  className={`font-extrabold ${
                                    isDark ? 'text-amber-300' : 'text-amber-700'
                                  }`}
                                >
                                  ქართული განმარტება:{' '}
                                </span>
                                {seif.translationKa}
                              </div>

                              {/* Practical Halakha L'Maaseh Box */}
                              <div
                                className={`p-2.5 rounded-xl border text-xs leading-relaxed ${
                                  isDark
                                    ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-100'
                                    : 'bg-emerald-50 border-emerald-600/35 text-emerald-950'
                                }`}
                              >
                                <div className="font-extrabold flex items-center gap-1.5 mb-0.5 text-emerald-600 dark:text-emerald-300">
                                  <Scale className="w-3.5 h-3.5 shrink-0" />
                                  <span>הלכה למעשה — პრაქტიკული ჰალახური დასკვნა:</span>
                                </div>
                                <p>{seif.halakhaLemaasehKa}</p>
                              </div>

                              {/* Minhag Comparison (Sephardic vs Ashkenazi) if available */}
                              {seif.minhagComparisonKa && (
                                <div
                                  className={`p-2.5 rounded-xl border text-xs leading-relaxed ${
                                    isDark
                                      ? 'bg-amber-950/25 border-amber-400/35 text-amber-100'
                                      : 'bg-amber-50/85 border-amber-500/35 text-[#3B2313]'
                                  }`}
                                >
                                  <span className="font-extrabold text-amber-600 dark:text-amber-300">
                                    🔍 მინჰაგების შედარება (ספרד מול אשכנז):{' '}
                                  </span>
                                  {seif.minhagComparisonKa}
                                </div>
                              )}

                              {/* Footer Row: Maran Sources & Direct Talmud Daf Jump */}
                              <div
                                className={`pt-1.5 border-t flex flex-wrap items-center justify-between gap-2 ${
                                  isDark ? 'border-amber-300/20' : 'border-amber-200/75'
                                }`}
                              >
                                <div className="text-[11px] opacity-85 flex items-center gap-1.5 flex-wrap">
                                  <BookOpen className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                                  <span className="font-extrabold">წყარო:</span>
                                  <span
                                    dir="rtl"
                                    className={`font-serif font-bold ${
                                      isDark ? 'text-amber-300' : 'text-amber-700'
                                    }`}
                                  >
                                    {seif.maranSourceHe}
                                  </span>
                                  <span>({seif.maranSourceKa})</span>
                                </div>

                                {seif.talmudLink && onNavigateToTalmudDaf && (
                                  <button
                                    type="button"
                                    data-raw-btn="true"
                                    data-flat-btn="true"
                                    onClick={() =>
                                      onNavigateToTalmudDaf(
                                        seif.talmudLink!.tractateId,
                                        seif.talmudLink!.dafId,
                                        'daf-section-gemara'
                                      )
                                    }
                                    className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border flex items-center gap-1 cursor-pointer transition-all ${
                                      isDark
                                        ? 'bg-gradient-to-b from-amber-400 to-amber-500 text-[#161921] border-amber-200/80'
                                        : 'bg-gradient-to-b from-amber-600 to-amber-700 text-white border-amber-400/70'
                                    }`}
                                  >
                                    <span>📖 გემარის წყარო: {seif.talmudLink.labelKa}</span>
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
