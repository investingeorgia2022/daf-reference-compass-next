import type {
  TorahAiLang,
  TorahHistoryTurn,
  TorahStudyMode,
  TorahTopicScope,
} from '../features/torahAi/torahAiTypes';

export type TorahQueryArchetype =
  | 'simple_fact'
  | 'source_verification'
  | 'practical_halacha'
  | 'comparative'
  | 'deep_sugya'
  | 'textual_study';

export type TorahResearchDepth = 'concise' | 'layered' | 'full_research';

export interface TorahResearchPlan {
  archetype: TorahQueryArchetype;
  depth: TorahResearchDepth;
  requiresPracticalComparison: boolean;
  requiresConditionalAnalysis: boolean;
  requiresMandatorySourceVerification: boolean;
  requiresTraditionSplit: boolean;
  requiresLayerTrace: boolean;
  includeRabbiReferralNote: boolean;
  suggestedMissingFactChecks: string[];
  isLikelyFollowUp: boolean;
}

const EXPLICIT_CANONICAL_REF_RE =
  /\b(?:Berakhot|Shabbat|Eruvin|Pesachim|Yoma|Sukkah|Beitzah|Rosh Hashanah|Taanit|Megillah|Moed Katan|Chagigah|Yevamot|Ketubot|Nedarim|Nazir|Sotah|Gittin|Kiddushin|Bava Kamma|Bava Metzia|Bava Batra|Sanhedrin|Makkot|Shevuot|Avodah Zarah|Horayot|Zevachim|Menachot|Chullin|Bekhorot|Arakhin|Temurah|Keritot|Meilah|Niddah|Orach Chayim|Yoreh De'?ah|Even HaEzer|Choshen Mishpat|Peninei Halakhah|Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Psalms|Proverbs|Isaiah|Jeremiah|Ezekiel|Mishneh Torah|Mishnah Berurah|Mishnah|Pirkei Avot|Shulchan Aru?kh|Tur)\s+\d{1,4}/i;

const HEBREW_CANONICAL_REF_RE =
  /(?:שולחן\s+ערוך|שו״ע|משנה\s+ברורה|רמב״ם|משנה\s+תורה|בראשית|שמות|ויקרא|במדבר|דברים|תהילים|משלי|ברכות|שבת|פסחים|יומא|סוכה|ביצה|מגילה|כתובות|גיטין|קידושין|חולין|עבודה\s+זרה|סנהדრიן)\s+[\u0590-\u05FF"״׳'\d]+/;

const GEORGIAN_CANONICAL_REF_RE =
  /(?:ბერახოთ|შაბათ|ფესახ|პესახ|ერუვინ|სუკა|მეგილა|ქეთუბოთ|გიტინ|ქიდუშინ|ხულინ|ავოდა\s+ზარა|სანჰედრინ|ბერეშით|შემოთ|ვაიკრა|ბამიდბარ|დევარიმ|დაბადებ|გამოსვლ|ლევიან|რიცხვნ|ფსალმუნ|ორახ\s+ხაიმ|იორე\s+დეყ?ა|ევენ\s+ჰაეზერ|ხოშენ\s+მიშპატ|სიმან)\s*\d+/i;

const SOURCE_VERIFICATION_RE =
  /verify|verification|fact[- ]check|exact\s+quote|primary\s+source|check\s+(?:the\s+)?source|is\s+it\s+(?:really|actually)\s+(?:in|from)|where\s+does\s+it\s+say|print(?:ed)?\s+edition|გადაამოწმ|დაადასტურ|ზუსტი\s+ციტატ|ზუსტი\s+წყარო|პირველწყარო|სად\s+წერია|მართლა\s+წერია|წყაროს\s+გადამოწმ|אמת\b|בדוק|בדיקת\s+מקור|מקור\s+מדויק|ציטוט\s+מדויק|איפה\s+כתוב/i;

const PRACTICAL_ACTION_RE =
  /allowed|permitted|forbidden|prohibited|obligat|requir|exempt|need\s+to|should\s+i|can\s+i|may\s+i|must\s+i|bediavad|lechatchila|reus|disposab|cook|reheat|light\s+candles|immerse|psak|how\s+do\s+i|შეიძლება|აკრძალ|ნებადართ|საჭიროა|ვალდებულ|მჭირდება|თავისუფალ|როგორ\s+მოვიქც|პრაქტიკ|დაშვებულ|უნდა|ბედიავად|ლეხათხილა|מותר|אסור|חייב|פטור|צריך|לברך|בדיעבד|לכתחילה|פסק|מעשה/i;

const PRACTICAL_HALACHA_RE =
  /halach|psak|allowed|permitted|forbidden|prohibited|obligat|requir|exempt|need\s+to|should\s+i|can\s+i|may\s+i|blessing|bracha|berakha|immerse|tevil|kosher|kashrut|shabbat|yom\s+tov|bediavad|lechatchila|custom|reus|disposab|storage|bottle|jar|cook|reheat|light\s+candles|fast\b|pray|tzitzit|tefillin|mezuz|niddah|mikveh|ჰალახ|პსაკ|შეიძლება|აკრძალ|ნებადართ|საჭიროა|ვალდებულ|მჭირდება|თავისუფალ|ბრახ|კურთხევ|როგორ\s+მოვიქც|პრაქტიკ|დაშვებულ|ტებილ|ტბილ|ტვილ|ჭურჭ|ბოთლ|ქილ|კოშერ|ქოშერ|კაშრუთ|შაბათ|ლოცვ|სანთლ|მეზუზ|მარხვ|ბედიავად|ლეხათხილა|הלכה|פסק|מותר|אסור|חייב|פטור|צריך|לברך|ברכה|טבילה|כשר|שבת|בדיעבד|לכתחילה|מנהג|מעשה/i;

const COMPARATIVE_RE =
  /compare|difference|distinguish|vs\.?|versus|disput|machloket|sephard|ashkenaz|lenien|stringen|opinion|views?|positions?|both\s+sides|agree|disagree|შეადარ|შედარებ|განსხვავ|სეფარდ|აშკენაზ|მახლოკეთ|დავა|სადავო|აზრთა|პოზიცი|მკაცრ|შემამსუბუქ|ლენიენტ|თანხმდ|השוו|הבדל|מחלוקת|ספרד|אשכנז|מקל|מחמיר|דעות|פוסקים|עמדות|חולקים|מסכימים/i;

const DEEP_SUGYA_RE =
  /deep\s+(?:study|research|analysis)|full\s+(?:research|analysis|sources)|all\s+(?:sources|layers)|trace\s+from|from\s+torah\s+to|tanakh.*talmud|rishonim.*acharonim|responsa|sugya|step[- ]by[- ]step\s+sources|comprehensive|სიღრმისეულ|სრული\s+კვლევ|ყველა\s+წყარო|ყველა\s+ფენ|თანახიდან|გემარ|თალმუდ.*რიშონიმ|რიშონიმ.*ახარონიმ|რესპონს|სუგია|დეტალურად\s+წყარო|מעמיק|מחקר\s+מלא|כל\s+המקורות|שכבות|תנ״ך.*תלמוד|ראשונים.*אחרונים|שו״ת|סוגיה/i;

const SIMPLE_FACT_RE =
  /^(?:what\s+is|what\s+does|who\s+is|who\s+was|when\s+is|when\s+was|define|meaning\s+of|how\s+many|რა\s+არის|რას\s+ნიშნავს|ვინ\s+არის|ვინ\s+იყო|როდის\s+არის|რამდენი|מהו|מהי|מה\s+זה|מי\s+היה|מי\s+זה|מתי|כמה)\b/i;

const FOLLOW_UP_SIGNAL_RE =
  /^(?:and\b|what\s+about|how\s+about|why\b|so\b|then\b|yes\b|no\b|ok\b|okay\b|also\b|what\s+if|suppose|if\s+it|for\s+that|in\s+that|it\s+is|they\s+are|storage\b|table\b|serving\b|glass\b|metal\b|plastic\b|ceramic\b|reused\b|disposable\b|both\b|neither\b|only\b|with\b|without\b|more\b|details?\b|explain\s+more|check\s+(?:this|that|him|it)|და\b|კი\b|არა\b|მაგრამ\b|ანუ\b|მაშ\b|თუ\b|ხოლო\b|ასევე\b|კიდევ\b|ამ\b|ეს\b|ის\b|იმათ|მაგ\b|მის|მათი|რა\s+აზრ|მომიყვანე|შესანახ|სათავს|მაგიდ|სუფრ|მინის|მეტალ|პლასტმას|კერამიკ|სეფარდ|აშკენაზ|ბრახ|קורא|ומה\b|מה\s+אם|וזה|אז\b|כן\b|לא\b|גם\b|בדיעבד|לכתחילה|ספרד|אשכנז|אחסון|שולחן|זכוכית|מתכת)/i;

const NAMED_AUTHORITY_FOLLOW_UP_RE =
  /or\s*le?tzion|ohr\s*le?tzion|yabia\s*omer|igrot\s*moshe|iggerot\s*moshe|minchat\s*shlomo|avnei\s*nezer|chelkat\s*yaakov|yalkut\s*yosef|tzitz\s*eliez|chazon\s*ish|arukh\s*hashulchan|aruch\s*hashulchan|mishnah\s*berurah|eliyah?\s*rabbah|kaf\s*ha-?chay?im|ben\s*ish\s*chai|shach|taz|rema|rambam|rashi|tosafot|ორ\s*ლეციონ|იაბია\s*ომერ|იგროთ\s*მოშე|მინხათ\s*შლომო|ავნე\s*ნეზერ|ხელკათ\s*იაკოვ|იალკუტ\s*იოსეფ|ხაზონ\s*იშ|მიშნა\s*ბრურა|ელია\s*რაბა|ქაფ\s*ჰახაიმ|רמ״א|ש״ך|ט״ז|אור\s*לציון|יביע\s*אומר|אגרות\s*משה|מנחת\s*שלמה|אבני\s*נזר|חלקת\s*יעקב/i;

const DISTINCT_TOPIC_KEYWORDS: ReadonlyArray<RegExp> = [
  /შაბათ[^\n]{0,20}სანთ|shabbat\s+candles|נרות\s+שבת|oc\s*263|orach\s+chayim\s+263/i,
  /მეზუზ|mezuz|מזוזה|yd\s*285|yoreh\s+de'?ah\s+285/i,
  /ხანუკ|ჰანუკ|chanukah|hanukkah|חנוכה|oc\s*670/i,
  /პესახ|ფესახ|pesach|passover|chametz|פסח|חמץ/i,
  /პურიმ|ფურიმ|purim|megillah|פורים|מגילה/i,
  /სუკოთ|სუკა|sukkot|sukkah|lulav|etrog|סוכה|לולב/i,
  /როშ\s+ჰაშან|rosh\s+hashanah|shofar|ראש\s+השנה|שופר/i,
  /იომ\s+ქიფურ|იომ\s+კიფურ|yom\s+kippur|יום\s+כיפור/i,
  /ტებილ|ტბილ|ტვილათ\s*ქელ|tevilat\s+keilim|tevilat\s+kelim|טבילת\s+כלים|wine\s+bottle|ღვინის\s+ბოთლ|yoreh\s+de'?ah\s+120/i,
  /მიკვე|მიქვე|mikveh|מקוה|yoreh\s+de'?ah\s+201/i,
  /ნიდა|niddah|נדה|yoreh\s+de'?ah\s+183/i,
  /ქაშრუთ|კაშრუთ|kashrut|kosher|meat.*milk|ხორც.*რძ|בשר\s+בחלב|yoreh\s+de'?ah\s+87/i,
  /თეფილინ|ტეფილინ|tefillin|תפילין/i,
  /ციცით|ტალით|tzitzit|tallit|ציצית|טלית/i,
  /ნეტილათ|netilat\s+yadayim|נטילת\s+ידיים/i,
  /ბირკატ\s+ჰამაზონ|birkat\s+hamazon|ברכת\s+המזון/i,
  /კრიათ\s+შემა|shema|קריאת\s+שמע/i,
  /ბრით\s+მილ|ბრიტ\s+მილ|brit\s+milah|bris|ברית\s+מילה/i,
  /ქორწინ|ხუფა|marriage|chuppah|ketubah|חופה|כתובה/i,
  /განქორწინ|გეტი|divorce|gittin|גירושין|גט/i,
  /გლოვ|დაკრძალვ|შივა|avelut|shiva|mourning|אבלות/i,
  /გიურ|conversion|giyur|גיור/i,
  /ცედაკ|tzedakah|charity|צדקה/i,
  /ლაშონ\s+ჰარა|lashon\s+hara|לשון\s+הרע/i,
  /ზოჰარ|კაბალ|zohar|kabbal|זוהר|קבלה/i,
];

function detectTopicBucketIndices(text: string): Set<number> {
  const buckets = new Set<number>();
  for (let i = 0; i < DISTINCT_TOPIC_KEYWORDS.length; i += 1) {
    if (DISTINCT_TOPIC_KEYWORDS[i]!.test(text)) {
      buckets.add(i);
    }
  }
  return buckets;
}

export function hasExplicitCanonicalRef(text: string): boolean {
  return (
    EXPLICIT_CANONICAL_REF_RE.test(text) ||
    HEBREW_CANONICAL_REF_RE.test(text) ||
    GEORGIAN_CANONICAL_REF_RE.test(text)
  );
}

/**
 * Determines whether the current user question is a contextual follow-up to the
 * previous conversation turn rather than an unrelated standalone topic.
 * Works generically across ALL domains, languages (ka/he/en), and modes.
 */
export function isContextualFollowUp(question: string, history: TorahHistoryTurn[]): boolean {
  const clean = question.trim();
  if (!clean || history.length === 0) return false;

  const currentHasCanonical = hasExplicitCanonicalRef(clean);
  const currentBuckets = detectTopicBucketIndices(clean);

  const recentUserText = history
    .filter((t) => t.role === 'user')
    .slice(-4)
    .map((t) => t.content)
    .join(' ');
  const priorBuckets = detectTopicBucketIndices(recentUserText);

  if (
    currentBuckets.size > 0 &&
    priorBuckets.size > 0 &&
    !Array.from(currentBuckets).some((b) => priorBuckets.has(b))
  ) {
    return false;
  }

  if (currentHasCanonical && currentBuckets.size === 0 && !FOLLOW_UP_SIGNAL_RE.test(clean)) {
    return false;
  }

  if (
    currentBuckets.size > 0 &&
    priorBuckets.size > 0 &&
    Array.from(currentBuckets).some((b) => priorBuckets.has(b))
  ) {
    return true;
  }

  if (NAMED_AUTHORITY_FOLLOW_UP_RE.test(clean) && !currentHasCanonical) {
    return true;
  }

  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  if (wordCount <= 5 && !currentHasCanonical && currentBuckets.size === 0) {
    return true;
  }

  if (FOLLOW_UP_SIGNAL_RE.test(clean)) {
    return true;
  }

  return false;
}

/**
 * Selects up to `maxTurns` relevant substantive previous user turns to keep multi-turn
 * retrieval anchored to the active topic thread, stopping at any unrelated topic boundary.
 */
export function selectRelevantPriorUserTurns(
  question: string,
  history: TorahHistoryTurn[],
  maxTurns = 4,
): string[] {
  if (!isContextualFollowUp(question, history)) return [];

  const currentBuckets = detectTopicBucketIndices(question);
  const collected: string[] = [];
  let anchorBuckets = new Set<number>(currentBuckets);

  for (let i = history.length - 1; i >= 0 && collected.length < maxTurns; i -= 1) {
    const turn = history[i];
    if (!turn || turn.role !== 'user') continue;
    const text = turn.content.trim();
    if (text.length < 3) continue;

    const turnBuckets = detectTopicBucketIndices(text);
    if (
      anchorBuckets.size > 0 &&
      turnBuckets.size > 0 &&
      !Array.from(turnBuckets).some((b) => anchorBuckets.has(b))
    ) {
      break;
    }
    if (anchorBuckets.size === 0 && turnBuckets.size > 0) {
      anchorBuckets = new Set(turnBuckets);
    }

    collected.unshift(text.slice(0, 220));
  }

  return collected;
}

function buildGenericMissingFactChecks(query: string, archetype: TorahQueryArchetype): string[] {
  if (archetype !== 'practical_halacha' && archetype !== 'deep_sugya') return [];
  const checks: string[] = [
    'who is acting and who/what is affected (person, object, ownership, status)',
    'the exact action, intention, and stage of the action (before, during, or after the event)',
    'when and where the case occurs, including weekday, Shabbat, Yom Tov, season, or local conditions when relevant',
    'quantity, measure, duration, frequency, and degree (only where relevant to the rule)',
    'whether the case is ordinary, accidental, unavoidable, urgent, dangerous, or involves significant loss',
    'lechatchila (in advance) versus bediavad (after the fact)',
    'relevant community custom and whether a Sephardic/Ashkenazic or other authority distinction is established by sources',
    'which factual details would materially change the outcome, and which details are immaterial',
  ];
  if (/shabbat|yom\\s+tov|cook|reheat|heat|electric|light|שבת|יום טוב|בישול/i.test(query)) {
    checks.push('the precise melacha or rabbinic concern implicated, and whether the case is direct, indirect, or an established exception');
  }
  if (/kosher|kashrut|meat|milk|dairy|mix|כשר|בשר|חלב/i.test(query)) {
    checks.push('contact conditions, temperature, time, quantity, utensil status, and relevant transfer pathways');
  }
  if (/pray|tefillah|minyan|time|zman|תפילה|זמן|מניין/i.test(query)) {
    checks.push('the applicable halachic time window, location-dependent factors, and whether prayer is communal or individual');
  }
  return checks;
}

/**
 * General-purpose adaptive research planner for ALL Torah, Talmud, Halacha, Kabbalah,
 * verification, comparative, and factual questions across Georgian, Hebrew, and English.
 */
export function planTorahResearchStrategy(params: {
  question: string;
  mode?: TorahStudyMode | undefined;
  scope?: TorahTopicScope | undefined;
  history?: TorahHistoryTurn[] | undefined;
}): TorahResearchPlan {
  const mode = params.mode ?? 'qa';
  const scope = params.scope ?? 'all';
  const history = params.history ?? [];
  const clean = params.question.trim();

  const priorTurns = selectRelevantPriorUserTurns(clean, history, 3);
  const combined = priorTurns.length > 0 ? `${priorTurns.join(' ')} ${clean}` : clean;
  const isLikelyFollowUp = priorTurns.length > 0;

  let archetype: TorahQueryArchetype;
  if (SOURCE_VERIFICATION_RE.test(clean)) {
    archetype = 'source_verification';
  } else if (mode === 'deep_study' || DEEP_SUGYA_RE.test(clean)) {
    archetype = 'deep_sugya';
  } else if (mode === 'compare_opinions' || (COMPARATIVE_RE.test(clean) && !PRACTICAL_HALACHA_RE.test(clean))) {
    archetype = 'comparative';
  } else if (
    mode === 'qa' &&
    SIMPLE_FACT_RE.test(clean) &&
    clean.length < 180 &&
    !PRACTICAL_ACTION_RE.test(clean) &&
    !COMPARATIVE_RE.test(clean)
  ) {
    archetype = 'simple_fact';
  } else if (
    mode === 'daily_halachot' ||
    PRACTICAL_HALACHA_RE.test(combined) ||
    (scope === 'halacha' && !SIMPLE_FACT_RE.test(clean))
  ) {
    archetype = 'practical_halacha';
  } else if (mode === 'structured_study' || mode === 'teacher' || hasExplicitCanonicalRef(clean)) {
    archetype = 'textual_study';
  } else if (COMPARATIVE_RE.test(combined)) {
    archetype = 'comparative';
  } else if (SIMPLE_FACT_RE.test(clean) && clean.length < 180) {
    archetype = 'simple_fact';
  } else if (scope === 'torah' || scope === 'talmud' || scope === 'rishonim' || scope === 'acharonim' || scope === 'kabbalah') {
    archetype = 'textual_study';
  } else {
    archetype = 'simple_fact';
  }

  const depth: TorahResearchDepth =
    archetype === 'deep_sugya' || (archetype === 'practical_halacha' && COMPARATIVE_RE.test(combined))
      ? 'full_research'
      : archetype === 'practical_halacha' || archetype === 'comparative' || archetype === 'textual_study' || archetype === 'source_verification'
        ? 'layered'
        : 'concise';

  return {
    archetype,
    depth,
    requiresPracticalComparison: archetype === 'practical_halacha' || archetype === 'comparative' || archetype === 'deep_sugya',
    requiresConditionalAnalysis: archetype === 'practical_halacha',
    requiresMandatorySourceVerification: true,
    requiresTraditionSplit:
      archetype === 'practical_halacha' || archetype === 'comparative' || archetype === 'deep_sugya' || scope === 'halacha',
    requiresLayerTrace: archetype === 'deep_sugya' || mode === 'deep_study',
    includeRabbiReferralNote: archetype === 'practical_halacha',
    suggestedMissingFactChecks: buildGenericMissingFactChecks(combined, archetype),
    isLikelyFollowUp,
  };
}

/**
 * Formats the active general-purpose research algorithm instructions for the system prompt
 * so every question type follows the right depth and verification workflow automatically.
 */
export function buildAdaptiveMethodologyInstructions(
  plan: TorahResearchPlan,
  lang: TorahAiLang,
): string[] {
  const archetypeDirective: Record<TorahQueryArchetype, string> = {
    simple_fact:
      '- ACTIVE QUESTION ARCHETYPE: SIMPLE FACTUAL / DEFINITION — Deliver a concise, direct, accurate answer backed by verified sources. Keep prose crisp and focused without unnecessary digressions, while still obeying every source-verification rule.',
    source_verification:
      '- ACTIVE QUESTION ARCHETYPE: SOURCE VERIFICATION — Audit every requested work, citation, quote, and location strictly against RETRIEVED_SOURCES. Explicitly state verification status per source (VERIFIED PRIMARY TEXT / VERIFIED EDITORIAL SUMMARY / UNVERIFIED REFERENCE), distinguish verified wording from secondary summaries, flag missing original text or unverified simanim/seifim, and state what requires checking in a printed edition.',
    practical_halacha:
      '- ACTIVE QUESTION ARCHETYPE: PRACTICAL HALACHA — Present relevant verified primary and codified sources; compare lenient vs. stringent views and Sephardic vs. Ashkenazic approaches separately; explain real disagreements without flattening them; separate educational analysis from practical psak; and advise consulting a qualified local rabbi/posek for a final practical ruling when appropriate.',
    comparative:
      '- ACTIVE QUESTION ARCHETYPE: COMPARATIVE ANALYSIS — Present each authority, school, or tradition separately with verified [S#] backing. Explicitly separate shared agreements from genuine disputes (machloket) and mark whether each point is explicit or inferred.',
    deep_sugya:
      '- ACTIVE QUESTION ARCHETYPE: DEEP MULTI-LAYER SUGYA RESEARCH — Execute full chronological layered research across ONLY the layers supported by RETRIEVED_SOURCES: Tanakh → Mishnah/Tosefta → Talmud (Bavli/Yerushalmi) → Geonim → Rishonim → Tur/Beit Yosef → Shulchan Arukh & Rema → Nosei Keilim (e.g. Shach, Taz, Mishnah Berurah, Eliyah Rabbah, Kaf HaChayim) → Acharonim → Responsa → contemporary Poskim. Explicitly note any layer lacking retrieved primary text.',
    textual_study:
      '- ACTIVE QUESTION ARCHETYPE: TEXTUAL / SOURCE STUDY — Ground the explanation tightly in the original passage from RETRIEVED_SOURCES: distinguish original wording, translation/meaning, key terms, commentators\' readings, and your synthesis.',
  };

  const analogyLabel =
    lang === 'he'
      ? 'היקש אנלוגי'
      : lang === 'en'
        ? 'analogy extension'
        : 'პრინციპის ანალოგიით გავრცელება';

  const lines: string[] = [
    '',
    'GENERAL ADAPTIVE RESEARCH ALGORITHM (APPLIES TO ALL TORAH, HALACHA, TALMUD, & FACTUAL QUESTIONS):',
    archetypeDirective[plan.archetype],
    `- RESEARCH DEPTH: ${plan.depth} | MANDATORY SOURCE VERIFICATION: ALWAYS ON (never skip verification at any complexity level).`,
    '- UNIVERSAL 5-STEP WORKFLOW FOR EVERY QUESTION:',
    '  (1) Identify the exact topic, question type, and whether earlier conversation turns supply essential context (preserve established facts from prior turns).',
    '  (2) Verify and rank retrieved sources from primary to secondary; check each source\'s verificationLevel (VERIFIED PRIMARY TEXT vs. VERIFIED EDITORIAL SUMMARY vs. UNVERIFIED REFERENCE).',
    '  (3) Separate facts verbatim from verified text, interpretations/commentaries, analogies/extensions, and AI synthesis.',
    '  (4) Answer strictly at the appropriate depth: concise for simple questions, layered for textual/comparative/practical questions, full chronological trace for deep sugyot.',
    '  (5) Disclose uncertainties, missing facts, unverified references, and pending print verifications honestly — never fabricate quotes, simanim, seifim, or false consensus.',
    '  (6) DERIVE THE SOURCE PATH FROM THE QUESTION, not from a fixed topic list: identify the relevant corpus and historical/legal period, then choose the appropriate primary text and its genuine interpretive chain. Do not force every question into Shabbat or Shulchan Arukh sources.',
    '  (7) SEARCH CONCEPTUALLY, NOT JUST LITERALLY: translate the user\'s meaning into standard Hebrew/Aramaic terminology used in the relevant classical literature; include precise technical terms and a few genuine synonyms while preserving the actual facts of the case.',
    '  (8) FOLLOW SEARCH LEADS TO FULL TEXT: a search-result title or reference is only a lead. Fetch the cited passage, inspect its surrounding context and relevant glosses, and reject results whose actual text does not address the claim.',
    '  (9) BUILD THE EVIDENCE CHAIN: distinguish the earliest available primary source, codification, major commentaries, later responsa, and contemporary application where those layers exist. Do not invent missing links or imply that every layer exists for every subject.',
    '  (10) TEST EACH CLAIM AGAINST ITS SOURCE: record whether the source states the rule explicitly, whether the conclusion is an interpretation, or whether it is only an analogy. A source that mentions the topic does not automatically support the proposed ruling.',
    '  (11) HANDLE DISAGREEMENT AND CUSTOM ONLY WHEN EVIDENCED: identify the named authorities and their actual positions; never manufacture Sephardic/Ashkenazic differences or a consensus from incomplete retrieval.',
  ];

  if (plan.requiresConditionalAnalysis) {
    lines.push(
      '- MISSING FACTS & CONDITIONAL ANALYSIS (PRACTICAL HALACHA):',
      `  * Before narrowing to one conclusion, check whether essential factual variables are missing: ${plan.suggestedMissingFactChecks.join('; ')}.`,
      '  * Do NOT delay the entire answer waiting for details and do NOT guess one branch blindly. Give a structured conditional analysis covering the main factual branches, then ask ONLY the essential targeted follow-up questions (put them in metadata "missingFacts" too).',
      '  * When relevant to obligations/blessings/rulings, distinguish explicitly among these practical outcome categories (and set metadata "practicalOutcome" accordingly):',
      '    - required_with_bracha (obligated / required with a blessing)',
      '    - stringent_without_bracha (stringent / recommended practice without a blessing due to safek or dispute)',
      '    - exempt (not required / exempt)',
      '    - needs_clarification (essential facts are still missing — do NOT issue a definitive practical ruling yet)',
      '    - unresolved (insufficient verified direct primary evidence — refuse to manufacture a ruling or default to immersion without a blessing)',
    );
  }

  lines.push(
    '- OFFLINE / UNVERIFIED RESPONSA & ANALOGY HONESTY (STRICT ANTI-HALLUCINATION):',
    '  * Any source marked verificationLevel="unverified_reference" (or origin="offline_reference") is ONLY a secondary research lead requiring verification against a printed edition or verified primary text.',
    '  * NEVER quote an unverified_reference source verbatim as original Hebrew text, NEVER invent a siman/seif/URL for it, and NEVER state that two poskim agree unless both positions are verified in primary text.',
    '  * NEVER claim an unverified responsum explicitly rules on the user\'s exact modern case (e.g. emptied commercial wine bottle).',
    `  * When applying a posek's principle from one case (e.g. packaging, jars, or general principle) to a different case, explicitly label it as an analogy extension ("${analogyLabel}") rather than a direct quoted ruling.`,
    '  * Whenever any referenced source has pendingVerification items, summarize what still needs print/primary verification in prose and include those items in metadata "pendingVerifications".',
  );

  if (plan.isLikelyFollowUp) {
    lines.push(
      '- MULTI-TURN CONTINUITY: This question appears to continue an earlier topic in the conversation. Preserve all factual details established by the user in previous turns (do not ask the user to repeat details already supplied) while updating the conditional analysis to reflect the newly supplied facts.',
    );
  }

  return lines;
}
