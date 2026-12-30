import type {
  RetrievedTorahSource,
  TorahAiLang,
  TorahClaimValidationItem,
  TorahEvidenceStatus,
  TorahHalachicCaseClassification,
  TorahHistoryTurn,
  TorahPracticalOutcome,
  TorahVesselCaseType,
  VerifiedTorahCitation,
} from '../features/torahAi/torahAiTypes';

export const UNRESOLVED_GEORGIAN_CONCLUSION =
  'ამ კონკრეტულ შემთხვევაზე დადასტურებული პირდაპირი პირველწყარო ვერ მოიძებნა. არსებული დაუდასტურებელი მითითებების საფუძველზე კონკრეტული პსაკის გამოტანა არ შეიძლება. ამ ეტაპზე ვერ განისაზღვრება, საჭიროა თუ არა ტვილა ან ბრახა.';

export const UNRESOLVED_HEBREW_CONCLUSION =
  'למקרה ספציפי זה לא נמצא מקור ראשוני ישיר מאומת. על בסיס ההפניות הלא מאומתות הקיימות לא ניתן להוציא פסק הלכה מעשי מחייב. בשלב זה לא ניתן לקבוע האם נדרשת טבילה או ברכה.';

export const UNRESOLVED_ENGLISH_CONCLUSION =
  'No verified direct primary source was found for this specific case. A definitive practical ruling cannot be issued based on the existing unverified references. At this stage it cannot be determined whether immersion or a blessing is required.';

export const UNRESOLVED_CONCLUSIONS: Record<TorahAiLang, string> = {
  ka: UNRESOLVED_GEORGIAN_CONCLUSION,
  he: UNRESOLVED_HEBREW_CONCLUSION,
  en: UNRESOLVED_ENGLISH_CONCLUSION,
};

/** Topic-neutral wording used when a practical ruling lacks verified direct-case primary evidence. */
export const GENERAL_UNRESOLVED_CONCLUSIONS: Record<TorahAiLang, string> = {
  ka: 'ამ კონკრეტულ შემთხვევაზე პირდაპირი და გადამოწმებული პირველწყარო, რომელიც ამ პრაქტიკულ დასკვნას ამყარებს, ჯერ არ დადასტურებულა. ამიტომ საბოლოო ჰალახური გადაწყვეტილების გამოტანა არსებული მტკიცებულებებით შეუძლებელია.',
  he: 'טרם אומת מקור ראשוני ישיר למקרה המסוים התומך במסקנה המעשית הזאת. לכן אין די בראיות הקיימות כדי לקבוע פסיקה מעשית סופית.',
  en: 'No verified direct primary source supporting this practical conclusion has yet been established for this specific case. The available evidence is therefore insufficient for a definitive practical ruling.',
};

/** Georgian-safe canonical work name replacements (removes English names and debug tags from prose/metadata). */
const EN_TO_KA_WORK_MAP: ReadonlyArray<[RegExp, string]> = [
  [/\s*\([^)]*(?:unverified\s+print\s+lead|siman\s+unverified|needs\s+print\s+verification|pending\s+print\s+verification|טרם\s+אומת\s+מול\s+דפוס|סימן\s+טרם\s+אומת)[^)]*\)/gi, ''],
  [/\bShulchan\s+Aru?kh,?\s+Yoreh\s+De'?ah\b/gi, 'შულხან ყარუხი, იორე დეყა'],
  [/\bShulchan\s+Aru?kh,?\s+Orach\s+Chayim\b/gi, 'შულხან ყარუხი, ორახ ხაიმი'],
  [/\bShulchan\s+Aru?kh,?\s+Even\s+Ha'?Ezer\b/gi, 'შულხან ყარუხი, ევენ ჰაეზერი'],
  [/\bShulchan\s+Aru?kh,?\s+Choshen\s+Mishpat\b/gi, 'შულხან ყარუხი, ხოშენ მიშპატი'],
  [/\bShulchan\s+Aru?kh\b/gi, 'შულხან ყარუხი'],
  [/\bYoreh\s+De'?ah\b/gi, 'იორე დეყა'],
  [/\bOrach\s+Chayim\b/gi, 'ორახ ხაიმი'],
  [/\bEven\s+Ha'?Ezer\b/gi, 'ევენ ჰაეზერი'],
  [/\bChoshen\s+Mishpat\b/gi, 'ხოშენ მიშპატი'],
  [/\bSiftei\s+Kohen\b/gi, 'შახი (სიფთეი ქოჰენი)'],
  [/\bTurei\s+Zahav\b/gi, 'ტაზი (ტურეი ზაჰავი)'],
  [/\bMishnah\s+Berurah\b/gi, 'მიშნა ბრურა'],
  [/\bEliyahu?\s+Rabbah\b/gi, 'ელია რაბა'],
  [/\bKaf\s+Ha-?Chay?im\b/gi, 'ქაფ ჰახაიმი'],
  [/\bMishneh\s+Torah,?\s+Forbidden\s+Foods\b/gi, 'მიშნე თორა, აკრძალული საკვების კანონები'],
  [/\bMishneh\s+Torah\b/gi, 'მიშნე თორა'],
  [/\bAvodah\s+Zarah\b/gi, 'ავოდა ზარა'],
  [/\bNumbers\b/gi, 'რიცხვნი'],
  [/\bGenesis\b/gi, 'დაბადება'],
  [/\bExodus\b/gi, 'გამოსვლა'],
  [/\bLeviticus\b/gi, 'ლევიანნი'],
  [/\bDeuteronomy\b/gi, 'მეორე რჯული'],
  [/\bBerakhot\b/gi, 'ბერახოთი'],
  [/\bShabbat\b/gi, 'შაბათი'],
  [/\bOr\s+Le?Tzion\b|\bOhr\s+Le?Tzion\b/gi, 'ორ ლეციონი'],
  [/\bYabia\s+Omer\b/gi, 'იაბია ომერი'],
  [/\bIgrot\s+Moshe\b|\bIggerot\s+Moshe\b/gi, 'იგროთ მოშე'],
  [/\bMinchat\s+Shlomo\b/gi, 'მინხათ შლომო'],
  [/\bAvnei\s+Nezer\b/gi, 'ავნე ნეზერი'],
  [/\bChelkat\s+Yaakov\b/gi, 'ხელკათ იაკოვი'],
  [/\bTevilat\s+Keilim\b|\bTevilat\s+Kelim\b/gi, 'ტვილათ ქელიმი'],
  [/\bkli\s+seudah\b/gi, 'სასუფრე ჭურჭელი'],
  [/\bRabbi\s+Ben-?Zion\s+Abba\s+Shaul\b/gi, 'რავ ბენ-ციონ აბა შაული'],
  [/\bRabbi\s+Ovadia\s+Yosef\b/gi, 'რავ ოვადია იოსეფი'],
  [/\bRabbi\s+Moshe\s+Feinstein\b/gi, 'რავ მოშე ფაინშტაინი'],
  [/\bRabbi\s+Shlomo\s+Zalman\s+Auerbach\b/gi, 'რავ შლომო ზალმან აუერბახი'],
  [/\bRabbi\s+Avraham\s+Bornsztain\b/gi, 'რავ ავრაჰამ ბორნშტაინი'],
  [/\bRabbi\s+Mordechai\s+Yaakov\s+Breisch\b/gi, 'რავ მორდეხაი იააკოვ ბრაიში'],
  [/\bUNVERIFIED\s+REFERENCE\b/gi, 'დაუდასტურებელი მითითება'],
  [/\bVERIFIED\s+PRIMARY\s+TEXT\b/gi, 'დადასტურებული პირველწყარო'],
  [/\bVERIFIED\s+EDITORIAL\s+SUMMARY\b/gi, 'დადასტურებული რედაქციული შეჯამება'],
  [/\bSefaria\b/g, 'სეფარია'],
];

const HE_TO_KA_PROSE_TERM_MAP: ReadonlyArray<[RegExp, string]> = [
  [/שו["״']?ת\s*אור\s+לציון/g, 'ორ ლეციონი'],
  [/שו["״']?ת\s*יביע\s+אומר/g, 'იაბია ომერი'],
  [/שו["״']?ת\s*אגרות\s+משה/g, 'იგროთ მოშე'],
  [/שו["״']?ת\s*מנחת\s+שלמה/g, 'მინხათ შლომო'],
  [/שו["״']?ת\s*אבני\s+נזר/g, 'ავნე ნეზერი'],
  [/שו["״']?ת\s*חלקת\s+יעקב/g, 'ხელკათ იაკოვი'],
  [/אור\s+לציון/g, 'ორ ლეციონი'],
  [/יביע\s+אומר/g, 'იაბია ომერი'],
  [/אגרות\s+משה/g, 'იგროთ მოშე'],
  [/שולחן\s+ערוך/g, 'შულხან ყარუხი'],
  [/יורה\s+דעה/g, 'იორე დეყა'],
  [/אורח\s+חיים/g, 'ორახ ხაიმი'],
  [/כלי\s+סעודה/g, 'სასუფრე ჭურჭელი'],
  [/כלי\s+אכילה/g, 'საკვები ჭურჭელი'],
  [/טבילת\s+כלים/g, 'ტვილათ ქელიმი'],
  [/ספק\s+ברכות/g, 'კურთხევის ეჭვი'],
  [/ספק\s+חיוב/g, 'ვალდებულების ეჭვი'],
  [/ס["״']?ק/g, 'ქვეპუნქტი'],
  [/סימן/g, 'სიმანი'],
  [/סעיף/g, 'პუნქტი'],
  [/אות/g, 'პუნქტი'],
  [/הג["״']?ה|הגה/g, 'რემას შენიშვნა'],
  [/חומרא/g, 'სიმკაცრე'],
  [/מנהג/g, 'ჩვეულება'],
  [/חיוב\s+גמור/g, 'სრული ვალდებულება'],
  [/פטור/g, 'თავისუფალია'],
  [/בדיעבד/g, 'ბედიავად'],
  [/לכתחילה/g, 'ლეხათხილა'],
  [/מחלוקת/g, 'აზრთა სხვადასხვაობა'],
  [/פסק/g, 'პსაკი'],
  [/סעיף\s+קטן/g, 'ქვეპუნქტი'],
];

const GEORGIAN_CHAR_RE = /[\u10A0-\u10FF\u1C90-\u1CBF]/g;
const HEBREW_CHAR_RE = /[\u0590-\u05FF]/g;
const LATIN_WORD_RE = /[A-Za-z][A-Za-z'’-]{1,}/g;

/** Counts characters in Georgian (Mkhedruli + Mtavruli), Hebrew, and Latin scripts. */
export function countScriptChars(text: string): { ka: number; he: number; latin: number } {
  const ka = (text.match(GEORGIAN_CHAR_RE) || []).length;
  const he = (text.match(HEBREW_CHAR_RE) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return { ka, he, latin };
}

/** Returns true when text contains predominantly non-Georgian prose (e.g. untranslated English sentence). */
export function isPredominantlyNonGeorgian(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  const { ka, he, latin } = countScriptChars(clean);
  if (ka === 0 && (latin >= 3 || he >= 3)) return true;
  if (latin > 0 && latin > ka * 0.9 && latin >= 12) return true;
  if (he > 0 && he > ka * 0.9 && he >= 10) return true;
  return false;
}

/**
 * Strips stray debug tags, untranslated English fragments, and inline Hebrew words/quotes
 * from Georgian prose or metadata fields. Original Hebrew lives solely on source cards.
 */
export function sanitizeGeorgianText(
  raw: string | undefined,
  options?: { isProse?: boolean; allowEmpty?: boolean; fallback?: string },
): string {
  let text = (raw || '').trim();
  if (!text) return options?.fallback ?? '';

  // Remove trailing internal tags in parentheses first
  text = text.replace(
    /\s*\([^)]*(?:unverified\s+print\s+lead|siman\s+unverified|pending\s+print\s+verification|needs\s+print\s+verification|טרם\s+אומת\s+מול\s+דפוס|סימן\s+טרם\s+אומת)[^)]*\)/gi,
    '',
  );

  // Translate well-known English and Hebrew rabbinic work/term names into clean Georgian
  for (const [re, replacement] of EN_TO_KA_WORK_MAP) {
    text = text.replace(re, replacement);
  }
  for (const [re, replacement] of HE_TO_KA_PROSE_TERM_MAP) {
    text = text.replace(re, replacement);
  }

  // Remove parenthetical Hebrew-only or English-only glosses (e.g. "(אורח חיים)" or "(glass storage)")
  text = text.replace(/\(\s*[\u0590-\u05FF"'״׳\s.,;:/-]{2,}\)/g, '');
  text = text.replace(/\(\s*[A-Za-z][A-Za-z0-9'"’\s.,;:/—–-]{2,}\)/g, '');

  // Remove quoted inline Hebrew excerpts inside Georgian prose ("..." containing Hebrew)
  text = text.replace(/[„"“'‘][^"“”„'’\n]{0,300}[\u0590-\u05FF][^"“”„'’\n]{0,300}["”'’]/g, '');

  // Remove remaining standalone Hebrew characters/words inside Georgian fields
  text = text.replace(/[\u0590-\u05FF][\u0590-\u05FF"'״׳]*/g, '');

  // Remove stray English-only sentences from Georgian prose when a sentence has no Georgian letters
  if (options?.isProse) {
    const lines = text.split('\n').map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '';
      if (/^#{1,6}\s/.test(trimmed)) {
        const headingCleaned = trimmed.replace(LATIN_WORD_RE, (w) =>
          /^(?:AI|PDF|URL|I|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(w) ? w : '',
        );
        return headingCleaned.replace(/\s{2,}/g, ' ').trim();
      }
      const sentences = trimmed.split(/(?<=[.!?])\s+/);
      const kept = sentences
        .filter((s) => !isPredominantlyNonGeorgian(s))
        .map((s) =>
          s
            .replace(LATIN_WORD_RE, (w) =>
              /^(?:AI|S\d+|I|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(w) ? w : '',
            )
            .replace(/\s{2,}/g, ' ')
            .replace(/\s+([.,;:!?])/g, '$1')
            .replace(/\(\s*\)/g, '')
            .replace(/-\s*ის\b/g, '')
            .trim(),
        )
        .filter(Boolean);
      return kept.join(' ').trim();
    });
    text = lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  } else {
    // Metadata / short label fields
    text = text
      .replace(LATIN_WORD_RE, (w) =>
        /^(?:AI|S\d+|I|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(w) ? w : '',
      )
      .replace(/\(\s*\)/g, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([.,;:!?])/g, '$1')
      .replace(/\s*[-–—]\s*$/g, '')
      .replace(/^\s*[-–—·:,]\s*/g, '')
      .trim();
  }

  if (!text || countScriptChars(text).ka === 0 || isPredominantlyNonGeorgian(text)) {
    return options?.allowEmpty ? '' : (options?.fallback ?? '');
  }
  return text;
}

/** Strips parenthetical verification debug suffixes from canonical reference titles before display. */
export function stripRefDebugTags(ref: string): string {
  return (ref || '')
    .replace(
      /\s*\([^)]*(?:unverified\s+print\s+lead|siman\s+unverified|needs\s+print\s+verification|pending\s+print\s+verification|טרם\s+אומת\s+מול\s+דפוס|סימן\s+טרם\s+אומת)[^)]*\)/gi,
      '',
    )
    .replace(/\s*—\s*Tevilat Keilim.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Classifies halachic case facts from current question + relevant prior conversation turns.
 * Explicitly separates Case A (emptied commercial wine bottle) from Case B (glass fruit-storage vessel).
 */
export function classifyHalachicCase(params: {
  question: string;
  history?: TorahHistoryTurn[] | undefined;
  lang: TorahAiLang;
}): TorahHalachicCaseClassification {
  const historyText = (params.history ?? [])
    .filter((t) => t.role === 'user')
    .slice(-4)
    .map((t) => t.content)
    .join(' ');
  const q = params.question.trim();
  const combined = `${historyText} ${q}`.toLowerCase();

  const isTevilatKeilim =
    /tevilat\s+keilim|tevilat\s+kelim|tevilah|immerse|immersion|yoreh\s+de'?ah\s+120|wine\s+bottle|glass\s+(?:jar|vessel|bottle|bowl|dish|cup|plate|pitcher|container)|serving\s+bowl|fruit\s+(?:bowl|container|storage|serving)|storage\s+container|טבילת\s+כלים|בקבוק\s+יין|כלי\s+זכוכית|צנצנת|ტებილ|ტბილ|ტვილათ|ტვილა.{0,30}(?:ჭურჭ|ბოთლ|ქილ|მინ|ღვინ|ხილ|ვალდებულ)|ღვინის\s+ბოთლ|ჭურჭე?ლ.{0,30}(?:ხილ|საკვებ|შესანახ|სათავს|კარად|მაგიდ|სუფრ)|(?:ხილ|საკვებ|შესანახ|სათავს|კარად|მაგიდ|სუფრ).{0,30}ჭურჭე?ლ|ორ\s+ლეციონ|იაბია\s+ომერ|იგროთ\s+მოშე|or\s*le?tzion|yabia\s*omer|igrot\s*moshe/i.test(
      combined,
    );

  if (!isTevilatKeilim) {
    return {
      domain: 'general_halacha',
      vesselType: 'non_vessel_general',
      material: 'unknown',
      acquisitionContext: 'unknown',
      intendedUse: 'unknown',
      permanence: 'unknown',
      tableUse: 'unknown',
      traditionRequested: /სეფარდ|ספרד|sephard/i.test(combined)
        ? 'sephardic'
        : /აშკენაზ|אשכנז|ashkenaz/i.test(combined)
          ? 'ashkenazi'
          : 'unspecified',
      materialDistinctions: [],
      confirmedFacts: [],
      missingFacts: [],
    };
  }

  const mentionsWineBottle =
    /wine\s+bottle|commercial\s+bottle|ღვინის\s+ბოთლ|ბოთლი.{0,45}ღვინ|בקבוק\s+יין|დაიცალა.*ბოთლ|ბოთლ.*დაიცალა/i.test(
      combined,
    );
  const mentionsWaterReuse = /წყალ|water|מים/i.test(combined);
  const mentionsFruit = /ხილ|fruit|פרי|פירות/i.test(combined);
  const mentionsStorage = /storage|სათავს|კარად|შესანახ|შენახვ|cupboard|cabinet|אחסון|ארון/i.test(combined);
  const mentionsNotTable =
    /არ\s+ვიყენებ.{0,30}მაგიდ|არ\s+მიაქვთ.{0,20}(?:მაგიდ|სუფრ)|not\s+brought\s+to\s+(?:the\s+)?table|never\s+(?:on|at)\s+(?:the\s+)?table|storage[- ]only|לא\s+מובא\s+לשולחן/i.test(
      combined,
    );
  const mentionsGlass = /glass|მინის|მინა|זכוכית|wine\s+bottle|ღვინის\s+ბოთლ/i.test(combined);
  const mentionsMetal = /metal|ლითონ|მეტალ|מתכת/i.test(combined);
  const mentionsPlastic = /plastic|პლასტმას|פלסטיק/i.test(combined);
  const mentionsCeramic = /ceramic|porcelain|კერამიკ|ფაიფურ|חרס|פורצלן/i.test(combined);
  const mentionsDisposable = /disposable|ერთჯერად|חד[- ]?פעמי|packaging|შეფუთვ|אריזה/i.test(combined);
  const mentionsReusable = /reusable|მრავალჯერად|רב[- ]?פעמי|permanent|მუდმივ|קבוע/i.test(combined);
  const mentionsTemp = /temporary|one[- ]?time|ერთხელ|დროებით|זמני/i.test(combined);
  const mentionsServing = /serving|table|სუფრ|მაგიდ|ლანგარ|הגשה|כלי\s+סעודה/i.test(combined) && !mentionsNotTable;
  const mentionsPurchasedWithProduct =
    /არაებრაელისგან.{0,40}ღვინ|ღვინოსთან\s+ერთად|bought\s+with\s+wine|purchased\s+with|commercial\s+wine|ღვინის\s+ბოთლი.*ვიყიდე/i.test(
      combined,
    );
  const mentionsPurchasedForStorage =
    /სპეციალურად\s+შესანახად|purchased\s+specifically\s+for\s+(?:food\s+)?storage|bought\s+for\s+storage|purpose[- ]built/i.test(
      combined,
    );

  const traditionRequested: TorahHalachicCaseClassification['traditionRequested'] =
    /სეფარდ|ספרד|sephard|ორ\s+ლეციონ|იაბია\s+ომერ|or\s*le?tzion|yabia\s*omer/i.test(combined)
      ? 'sephardic'
      : /აშკენაზ|אשכנז|ashkenaz|იგროთ\s+მოშე|igrot\s*moshe/i.test(combined)
        ? 'ashkenazi'
        : 'unspecified';

  const currentMentionsWine = /ღვინ|wine\s+bottle|בקבוק\s+יין/i.test(q);
  const currentMentionsFruit = /ხილ|fruit|פרי|פירות/i.test(q);

  const caseId: TorahHalachicCaseClassification['caseId'] =
    currentMentionsWine && currentMentionsFruit
      ? 'mixed_cases'
      : currentMentionsWine || (mentionsWineBottle && !currentMentionsFruit)
        ? 'case_a_wine_bottle'
        : currentMentionsFruit || mentionsFruit
          ? 'case_b_fruit_storage'
          : 'other';

  const material: TorahHalachicCaseClassification['material'] = mentionsGlass
    ? 'glass'
    : mentionsMetal
      ? 'metal'
      : mentionsPlastic
        ? 'plastic'
        : mentionsCeramic
          ? 'ceramic'
          : 'unknown';

  let vesselType: TorahVesselCaseType;
  if (mentionsPurchasedForStorage) {
    vesselType = 'dedicated_storage_vessel';
  } else if (mentionsWineBottle && mentionsDisposable) {
    vesselType = 'disposable_packaging';
  } else if (mentionsWineBottle && mentionsReusable) {
    vesselType = 'reusable_commercial_bottle';
  } else if (mentionsWineBottle && (mentionsWaterReuse || mentionsStorage)) {
    vesselType = 'repurposed_packaging';
  } else if (mentionsWineBottle) {
    vesselType = 'repurposed_packaging';
  } else if (mentionsStorage && mentionsNotTable) {
    vesselType = 'storage_only_vessel';
  } else if (mentionsServing) {
    vesselType = 'serving_vessel';
  } else if (mentionsStorage) {
    vesselType = 'dedicated_storage_vessel';
  } else {
    vesselType = 'purpose_built_household_vessel';
  }

  const acquisitionContext: TorahHalachicCaseClassification['acquisitionContext'] =
    mentionsPurchasedWithProduct || mentionsWineBottle
      ? 'purchased_with_product'
      : mentionsPurchasedForStorage
        ? 'purchased_as_vessel'
        : 'unknown';

  const intendedUse: TorahHalachicCaseClassification['intendedUse'] = mentionsWaterReuse
    ? 'water_reuse'
    : mentionsNotTable || (mentionsStorage && !mentionsServing)
      ? 'storage_only'
      : mentionsServing
        ? 'serving'
        : 'unknown';

  const permanence: TorahHalachicCaseClassification['permanence'] = mentionsReusable
    ? 'permanent'
    : mentionsTemp
      ? 'temporary'
      : 'unknown';

  const tableUse: TorahHalachicCaseClassification['tableUse'] = mentionsNotTable
    ? 'not_brought_to_table'
    : mentionsServing
      ? 'brought_to_table'
      : 'unknown';

  const confirmedFacts: string[] = [];
  const missingFacts: string[] = [];
  const materialDistinctions: string[] = [
    'original_purpose_vs_subsequent_purpose',
    'ownership_at_acquisition',
    'permanent_vs_temporary_use',
    'food_storage_vs_serving',
    'vessel_material',
    'packaging_vs_independent_vessel',
  ];

  const lang = params.lang;
  if (material !== 'unknown') {
    const matLabel: Record<string, Record<TorahAiLang, string>> = {
      glass: { ka: 'მასალა: მინა', he: 'חומר: זכוכית', en: 'Material: glass' },      metal: { ka: 'მასალა: ლითონი', he: 'חומר: מתכת', en: 'Material: metal' },
      plastic: { ka: 'მასალა: პლასტმასი', he: 'חומר: פלסטיק', en: 'Material: plastic' },
      ceramic: { ka: 'მასალა: კერამიკა', he: 'חומר: חרס/פורצלן', en: 'Material: ceramic' },
    };
    confirmedFacts.push(matLabel[material]![lang]);
  } else {
    missingFacts.push(
      lang === 'he'
        ? 'מהו החומר של הכלי (זכוכית, מתכת, פלסטיק או חרס)?'
        : lang === 'en'
          ? 'What material is the vessel made of (glass, metal, plastic, or ceramic)?'
          : 'რისგანაა დამზადებული ჭურჭელი (მინა, ლითონი, პლასტმასი თუ კერამიკა)?',
    );
  }

  if (caseId === 'case_a_wine_bottle' || caseId === 'mixed_cases') {
    if (acquisitionContext === 'purchased_with_product') {
      confirmedFacts.push(
        lang === 'he'
          ? 'נרכש ביחד עם היין ממוכר שאינו יהודי'
          : lang === 'en'
            ? 'Purchased together with wine from a non-Jewish seller'
            : 'შეძენილია ღვინოსთან ერთად არაებრაელი გამყიდველისგან',
      );
    }
    if (mentionsWaterReuse) {
      confirmedFacts.push(
        lang === 'he'
          ? 'מיועד לשימוש חוזר למים לאחר התרוקנות היין'
          : lang === 'en'
            ? 'Intended to be reused for water after the wine is emptied'
            : 'ღვინის დაცლის შემდეგ წყლის ჩასასხმელად არის გამიზნული',
      );
    }
    if (!mentionsDisposable && !mentionsReusable) {
      missingFacts.push(
        lang === 'he'
          ? 'האם הבקבוק הוא אריזה חד-פעמית רגילה או בקבוק שנועד מראש לשימוש חוזר?'
          : lang === 'en'
            ? 'Is the bottle disposable commercial packaging or designed for repeated reuse?'
            : 'არის თუ არა ბოთლი ჩვეულებრივი ერთჯერადი კომერციული შეფუთვა თუ მრავალჯერადი გამოყენებისთვის შექმნილი?',
      );
    }
    if (permanence === 'unknown') {
      missingFacts.push(
        lang === 'he'
          ? 'האם השימוש החוזר הוא זמני/חד-פעמי או קבוע בבית?'
          : lang === 'en'
            ? 'Will the bottle be reused only temporarily/once or permanently as a household water vessel?'
            : 'გამოყენება დროებითი/ერთჯერადია თუ მუდმივი საოჯახო წყლის ჭურჭლად დატოვებას აპირებთ?',
      );
    }
  }

  if (caseId === 'case_b_fruit_storage' || caseId === 'mixed_cases') {
    if (mentionsStorage) {
      confirmedFacts.push(
        lang === 'he'
          ? 'מיועד לאחסון פירות באחסון/ארון'
          : lang === 'en'
            ? 'Used for fruit storage in a cupboard/storage area'
            : 'გამოიყენება ხილის შესანახად სათავსოში/კარადაში',
      );
    }
    if (mentionsNotTable) {
      confirmedFacts.push(
        lang === 'he'
          ? 'אינו מובא לשולחן ואינו משמש לאכילה ישירה'
          : lang === 'en'
            ? 'Not brought to the dining table or used for direct eating'
            : 'არ მიაქვთ სუფრაზე და არ გამოიყენება უშუალოდ საჭმელად',
      );
    }
    if (acquisitionContext === 'unknown') {
      missingFacts.push(
        lang === 'he'
          ? 'האם הכלי נרכש במיוחד לאחסון מזון או שהיה אריזה מסחרית שנוצלה מחדש?'
          : lang === 'en'
            ? 'Was the glass container specifically purchased for permanent food storage or repurposed from commercial packaging?'
            : 'სპეციალურად საკვების მუდმივი შენახვისთვის იყიდეთ თუ კომერციული შეფუთვიდან გამოიყენეთ ხელახლა?',
      );
    }
    if (tableUse === 'unknown') {
      missingFacts.push(
        lang === 'he'
          ? 'האם הכלי משמש לעיתים גם להגשה לשולחן או לאכילה ישירה?'
          : lang === 'en'
            ? 'Is the container ever used for serving at the table or direct eating?'
            : 'გამოიყენება თუ არა ეს ჭურჭელი ოდესმე სუფრაზე მისართმევად ან უშუალოდ მისგან საჭმელად?',
      );
    }
  }

  if (traditionRequested === 'unspecified') {
    missingFacts.push(
      lang === 'he'
        ? 'איזו מסורת פסיקה אתה שומר (ספרדית, אשכנזית או פוסק מסוים)?'
        : lang === 'en'
          ? 'Which halachic custom or authority do you follow (Sephardic, Ashkenazic, or a specific posek)?'
          : 'რომელ ჰალახურ ტრადიციას ან პოსეკს მიჰყვებით (სეფარდული, აშკენაზური თუ კონკრეტული რაბი)?',
    );
  }

  return {
    domain: 'tevilat_keilim',
    caseId,
    vesselType,
    material,
    acquisitionContext,
    intendedUse,
    permanence,
    tableUse,
    traditionRequested,
    materialDistinctions,
    confirmedFacts,
    missingFacts,
    primaryClarificationQuestion: missingFacts[0],
  };
}

/** Maps retrieval origin and verificationLevel into the 6-state evidence status enum. */
export function resolveEvidenceStatus(source: {
  retrievalOrigin: string;
  verificationLevel?: string | undefined;
  isAnalogyExtension?: boolean | undefined;
  directCaseMatch?: boolean | undefined;
  sourceLayer?: string | undefined;
}): TorahEvidenceStatus {
  // Missing or unknown verification metadata must never be promoted to verified evidence.
  if (
    source.retrievalOrigin === 'offline_reference' ||
    source.verificationLevel !== 'verified_primary_text' &&
      source.verificationLevel !== 'verified_editorial_summary'
  ) {
    return 'UNVERIFIED_REFERENCE';
  }
  if (source.verificationLevel === 'verified_editorial_summary') {
    return 'VERIFIED_EDITORIAL_SUMMARY';
  }
  if (source.isAnalogyExtension) {
    return 'ANALOGY_ONLY';
  }
  if (source.sourceLayer === 'interpretation') {
    return 'VERIFIED_SECONDARY';
  }
  return 'VERIFIED_PRIMARY';
}

const UNVERIFIED_CLAIM_ASSERTION_RE =
  /(?:ორ\s+ლეციონი?|אור\s+לציון|or\s*le?tzion|ohr\s*le?tzion|იაბია\s+ომერ|יביע\s+אומר|yabia\s*omer|იგროთ\s+მოშე|אגרות\s+משה|igrot\s*moshe|iggerot\s*moshe|მინხათ\s+შლომო|מנחת\s+שלמה|minchat\s*shlomo|ავნე\s+ნეზერ|אבני\s+נזר|avnei\s*nezer|ხელკათ\s+იაკოვ|חלקת\s+יעקב|chelkat\s*yaakov).{0,80}(?:პირდაპირ\s+ფსკვნის|პირდაპირ\s+ადგენს|პირდაპირ\s+ამბობს|პირდაპირ\s+ათავისუფლებს|explicitly\s+rules|explicitly\s+states|directly\s+rules|definitively\s+exempts|מפורשות\s+פוסק|פוסק\s+במפורש)/i;

const UNSUPPORTED_CONSENSUS_RE =
  /(?:ყველა\s+(?:სეფარდ|აშკენაზ|პოსეკ|ავტორიტეტ)|საერთო\s+(?:სეფარდული|აშკენაზური|ჰალახური)\s+კონსენსუსი|ერთსულოვნად\s+თანხმდებიან|all\s+(?:sephardic|ashkenazic|authorities|poskim)\s+agree|universal\s+consensus|unanimous(?:ly)?\s+(?:agree|rule)|כל\s+(?:הספרדים|האשכנזים|הפוסקים)\s+מסכימים|קונצנזוס\s+מוחלט)/i;

/**
 * Detects explicit practical permission, prohibition, or obligation language
 * across topics and supported response languages. Questions and explanations
 * are not treated as rulings.
 */
const DEFINITIVE_RULING_WITHOUT_PRIMARY_RE =
  /(?:\b(?:is|are|is not|are not)\s+(?:permitted|allowed|prohibited|forbidden|required|obligatory|exempt)\b|\b(?:may|must|shall)\s+(?:be\s+)?(?:carried|used|eaten|cooked|moved|handled|performed|immersed|done)\b|\b(?:does not|do not|does|do)\s+require\b|\bthere is no need to\b|\bdefinitely\s+(?:permitted|allowed|prohibited|forbidden|required|exempt)\b|מותר|אסור|חייב(?:תים|ות|ים)?|פטור(?:ים|ה)?|צריך|צריכים|חובה|אין צורך|ניתן|נאסר|נדרש|(?:არ არის|არის)\s+ნებადართული|ნებადართულია|აკრძალულია|დაუშვებელია|ვალდებულია|თავისუფალია|აუცილებელია|სავალდებულოა|არ\s+სჭირდება|საჭირო\s+არ\s+არის|შეიძლება\s+(?:გადატანა|გამოყენება|ჭამა|მომზადება|შესრულება|ჩაძირვა|შეხება|ტარება)|არ\s+შეიძლება\s+(?:გადატანა|გამოყენება|ჭამა|მომზადება|შესრულება|ჩაძირვა|შეხება|ტარება))/i;

const isDefinitivePracticalRulingSentence = (sentence: string): boolean =>
  !/[?؟]\\s*$/.test(sentence) && DEFINITIVE_RULING_WITHOUT_PRIMARY_RE.test(sentence);

/**
 * Deterministic post-generation claim-level evidence validator.
 * Runs across ALL study modes AFTER model generation and BEFORE displaying the final answer.
 */
export function runClaimLevelValidation(params: {
  prose: string;
  citations: VerifiedTorahCitation[];
  retrievedSources: RetrievedTorahSource[];
  caseClassification: TorahHalachicCaseClassification;
  requestedOutcome?: TorahPracticalOutcome | undefined;
  lang: TorahAiLang;
}): {
  prose: string;
  practicalOutcome?: TorahPracticalOutcome | undefined;
  unresolvedReason?: string | undefined;
  claimValidations: TorahClaimValidationItem[];
  forcedUnresolved: boolean;
} {
  const claims: TorahClaimValidationItem[] = [];
  const hasVerifiedDirectCaseSource = params.citations.some(
    (c) =>
      c.verified &&
      c.retrievalOrigin !== 'offline_reference' &&
      c.verificationLevel === 'verified_primary_text' &&
      Boolean(c.heText?.trim()) &&
      c.attributionVerified === true &&
      c.directCaseMatch === true &&
      c.conclusionVerified === true &&
      !c.isAnalogyExtension,
  );
  const hasUnverifiedResponsa =
    params.citations.some((c) => {
      const verifiedLevel =
        c.verificationLevel === 'verified_primary_text' ||
        c.verificationLevel === 'verified_editorial_summary';
      const requiredTextAvailable =
        c.verificationLevel === 'verified_primary_text'
          ? Boolean(c.heText?.trim())
          : Boolean(c.heText?.trim() || c.enText?.trim() || c.kaText?.trim());
      return c.retrievalOrigin === 'offline_reference' || !verifiedLevel || !requiredTextAvailable;
    }) ||
    params.retrievedSources.some((s) => {
      const verifiedLevel =
        s.verificationLevel === 'verified_primary_text' ||
        s.verificationLevel === 'verified_editorial_summary';
      const requiredTextAvailable =
        s.verificationLevel === 'verified_primary_text'
          ? Boolean(s.heText?.trim())
          : Boolean(s.heText?.trim() || s.enText?.trim() || s.kaText?.trim());
      return s.retrievalOrigin === 'offline_reference' || !verifiedLevel || !requiredTextAvailable;
    });
  const isModernTevilatSubcase =
    params.caseClassification.domain === 'tevilat_keilim' &&
    (params.caseClassification.caseId === 'case_a_wine_bottle' ||
      params.caseClassification.caseId === 'case_b_fruit_storage' ||
      params.caseClassification.caseId === 'mixed_cases');

  // Record claim validation entries for each cited source
  for (const cit of params.citations) {
    const isOffline = cit.retrievalOrigin === 'offline_reference';
    const hasVerifiedLevel =
      cit.verificationLevel === 'verified_primary_text' ||
      cit.verificationLevel === 'verified_editorial_summary';
    const hasRequiredText =
      cit.verificationLevel === 'verified_primary_text'
        ? Boolean(cit.heText?.trim())
        : Boolean(cit.heText?.trim() || cit.enText?.trim() || cit.kaText?.trim());
    const isUnverified = isOffline || !hasVerifiedLevel || !hasRequiredText;
    const isAnalogy = Boolean(cit.isAnalogyExtension);
    const hasOrigText = Boolean(!isUnverified && cit.heText?.trim());
    const evidenceStatus = isUnverified
      ? 'UNVERIFIED_REFERENCE'
      : resolveEvidenceStatus({
          retrievalOrigin: cit.retrievalOrigin,
          verificationLevel: cit.verificationLevel,
          isAnalogyExtension: isAnalogy,
          directCaseMatch: cit.directCaseMatch,
          sourceLayer: cit.sourceLayer,
        });
    // No current retrieval path has an auditable fact-to-source-text applicability proof.
    const directCaseMatch = false;
    // Generic citation verification is not independent proof of author attribution.
    const attributionVerified = !isUnverified && cit.attributionVerified === true;
    // A direct factual match is necessary but not sufficient: the source must also
    // have an independently verified conclusion supporting the proposed outcome.
    // A model-supplied conclusion flag is not proof that the primary text entails the ruling.
    const conclusionVerified = false;

    claims.push({
      claimText: cit.displayTitleByLang?.[params.lang] || stripRefDebugTags(cit.canonicalRef),
      sourceId: cit.sourceId,
      verificationLevel: isUnverified ? 'unverified_reference' : cit.verificationLevel!,
      evidenceStatus,
      originalTextAvailable: hasOrigText,
      directCaseMatch,
      attributionVerified,
      conclusionVerified,
      isAnalogy,
      supportsPracticalOutcome: conclusionVerified,
      action: isUnverified
        ? 'downgraded_unverified'
        : isAnalogy
          ? 'qualified_as_analogy'
          : 'kept',
      reason: isUnverified
        ? 'Original text unavailable; direct quotation, verified attribution, and practical ruling support blocked.'
        : isAnalogy
          ? 'General source or analogy extension; cannot be presented as a direct ruling for this exact modern case.'
          : undefined,
    });
  }

  // Inspect prose sentences for unsupported claims and strip/qualify them deterministically
  const keptLines: string[] = [];
  for (const rawLine of params.prose.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      keptLines.push('');
      continue;
    }
    const sentences = line.split(/(?<=[.!?])\s+/);
    const safeSentences: string[] = [];
    for (const sent of sentences) {
      if (hasUnverifiedResponsa && UNVERIFIED_CLAIM_ASSERTION_RE.test(sent)) {
        claims.push({
          claimText: sent.slice(0, 180),
          verificationLevel: 'unverified_reference',
          evidenceStatus: 'UNVERIFIED_REFERENCE',
          originalTextAvailable: false,
          directCaseMatch: false,
          attributionVerified: false,
          conclusionVerified: false,
          isAnalogy: true,
          supportsPracticalOutcome: false,
          action: 'stripped_unsupported',
          reason: 'Claim asserts an unverified responsum explicitly rules on the specific case.',
        });
        continue;
      }
      if (UNSUPPORTED_CONSENSUS_RE.test(sent) && !hasVerifiedDirectCaseSource) {
        claims.push({
          claimText: sent.slice(0, 180),
          verificationLevel: 'unsupported',
          evidenceStatus: 'UNSUPPORTED',
          originalTextAvailable: false,
          directCaseMatch: false,
          attributionVerified: false,
          conclusionVerified: false,
          isAnalogy: false,
          supportsPracticalOutcome: false,
          action: 'stripped_unsupported',
          reason: 'Unsupported consensus claim removed because direct primary rulings are not verified.',
        });
        continue;
      }
      if (!hasVerifiedDirectCaseSource && isDefinitivePracticalRulingSentence(sent)) {
        claims.push({
          claimText: sent.slice(0, 180),
          verificationLevel: 'unsupported',
          evidenceStatus: 'UNSUPPORTED',
          originalTextAvailable: false,
          directCaseMatch: false,
          attributionVerified: false,
          conclusionVerified: false,
          isAnalogy: false,
          supportsPracticalOutcome: false,
          action: 'stripped_unsupported',
          reason: 'Topic-neutral definitive practical ruling claim blocked without verified direct primary evidence.',
        });
        continue;
      }
      safeSentences.push(sent);
    }
    if (safeSentences.length > 0) {
      keptLines.push(safeSentences.join(' '));
    }
  }

  let finalProse = keptLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  let practicalOutcome = params.requestedOutcome;
  let unresolvedReason: string | undefined;
  let forcedUnresolved = false;

  // Non-negotiable evidence lock: if no verified direct-case primary source backs a practical ruling,
  // refuse to manufacture required_with_bracha / stringent_without_bracha / exempt!
  if (
    (params.citations.length === 0 || !hasVerifiedDirectCaseSource) &&
    (practicalOutcome === 'required_with_bracha' ||
      practicalOutcome === 'stringent_without_bracha' ||
      practicalOutcome === 'exempt' ||
      (isModernTevilatSubcase && !practicalOutcome) ||
      params.prose.split(/(?<=[.!?])\s+/).some(isDefinitivePracticalRulingSentence))
  ) {
    practicalOutcome = 'unresolved';
    forcedUnresolved = true;
    unresolvedReason = isModernTevilatSubcase
      ? UNRESOLVED_CONCLUSIONS[params.lang]
      : GENERAL_UNRESOLVED_CONCLUSIONS[params.lang];
    const conclusionLine = unresolvedReason;
    if (!finalProse.includes(conclusionLine.slice(0, 48))) {
      finalProse = finalProse ? `${finalProse}\n\n${conclusionLine}` : conclusionLine;
    }
  }

  return {
    prose: finalProse,
    practicalOutcome,
    unresolvedReason,
    claimValidations: claims,
    forcedUnresolved,
  };
}