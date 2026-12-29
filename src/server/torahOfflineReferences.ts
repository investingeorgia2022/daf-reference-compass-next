import type {
  RetrievedTorahSource,
  TorahAiLang,
  TorahSourceVerificationLevel,
  TorahTopicScope,
  TorahTradition,
} from '../features/torahAi/torahAiTypes';

export interface OfflineResponsaEntry {
  id: string;
  work: string;
  heWork: string;
  displayTitleByLang: Record<TorahAiLang, string>;
  author: string;
  heAuthor: string;
  authorByLang: Record<TorahAiLang, string>;
  canonicalRef: string;
  heRef: string;
  volume?: string | undefined;
  locationLabel?: string | undefined;
  siman?: string | undefined;
  tradition: TorahTradition;
  /** Strictly defaults to 'unverified_reference' until human verification against printed edition or primary source. */
  verificationLevel: TorahSourceVerificationLevel;
  /** Verified verbatim Hebrew text ONLY when independently confirmed against a primary edition. Never fabricate. */
  verifiedHeText?: string | undefined;
  editorialSummary: Record<TorahAiLang, string>;
  verificationNote: Record<TorahAiLang, string>;
  verificationProvenance: string;
  verificationDate: string;
  /** Default English checklist (kept for backwards compatibility). */
  pendingVerification: string[];
  /** Fully localized verification checklists per language (zero English leaks in Georgian/Hebrew UI). */
  pendingVerificationByLang: Record<TorahAiLang, string[]>;
  directCaseMatch: boolean;
  isAnalogyExtension: boolean;
  authorityRank: number;
  matchPatterns: ReadonlyArray<RegExp>;
  topicTags: ReadonlyArray<'tevilat_keilim'>;
}

const TEVILAT_KEILIM_TOPIC_RE =
  /tevilat\s+keilim|tevilat\s+kelim|tevilah|immerse|immersion|yoreh\s+de'?ah\s+120|wine\s+bottle|glass\s+jar|glass\s+vessel|packaging|reus|storage\s+container|fruit\s+(?:bowl|container|storage)|טבילת\s+כלים|טבילה|בקבוק\s+יין|כלי\s+זכוכית|כלי\s+אחסון|אריזה|יורה\s+דעה\s+120|יו״ד\s+ק״כ|ტებილ|ტბილ|ტვილათ\s*ქელ|ტვილა.{0,24}(?:ჭურჭ|ბოთლ|ქილ|მინ|ღვინ|ხილ)|ჭურჭ|ბოთლ|ქილ.{0,20}(?:მინ|შენახ|ხელახ)|ღვინის\s+ბოთლ|ხილის\s+(?:შესანახ|დასადებ)|საკვების\s+შესანახ|ორ\s+ლეციონ|אור\s+לציון|or\s+le?tzion|ohr\s+le?tzion|יביע\s+אומר|იაბია\s+ომერ|yabia\s+omer|אגרות\s+משה|იგროთ\s+მოშე|igrot\s+moshe|iggerot\s+moshe|მინხათ\s*შლომო|מנחת\s*שלמה|minchat\s*shlomo|ავნე\s*ნეზერ|אבני\s*נזר|avnei\s*nezer|ხელკათ\s*იაკოვ|חלקת\s*יעקב|chelkat\s*yaakov/i;

/**
 * Curated offline reference registry for Responsa collections not digitized in full on Sefaria.
 * CRITICAL POLICY:
 * - Every entry without independently checked primary text MUST remain 'unverified_reference'.
 * - Never place fabricated Hebrew quotations in verifiedHeText.
 * - Editorial summaries are always paraphrases and never substitute for primary-text proof.
 * - Georgian display fields contain pure Georgian prose only (zero raw Hebrew or English tags).
 */
export const TORAH_OFFLINE_REFERENCES: ReadonlyArray<OfflineResponsaEntry> = [
  {
    id: 'or-letzion-oc-1-24-packaging',
    work: 'Or LeTzion',
    heWork: 'שו״ת אור לציון',
    displayTitleByLang: {
      ka: 'შუთ ორ ლეციონი, ნაწილი I, ორახ ხაიმი, სიმანი 24-ის ბოლო',
      he: 'שו״ת אור לציון, חלק א׳, אורח חיים, סוף סימן כ״ד',
      en: 'Or LeTzion, Part I, Orach Chayim 24 (end)',
    },
    author: 'Rabbi Ben-Zion Abba Shaul',
    heAuthor: 'הרב בן ציון אבא שאול',
    authorByLang: {
      ka: 'რავ ბენ-ციონ აბა შაული',
      he: 'הרב בן ציון אבא שאול',
      en: 'Rabbi Ben-Zion Abba Shaul',
    },
    canonicalRef: 'Or LeTzion, Part I, Orach Chayim 24 (end — unverified print lead)',
    heRef: 'שו״ת אור לציון, חלק א׳, אורח חיים, סוף סימן כ״ד',
    volume: 'Part I, Orach Chayim',
    locationLabel: 'End of siman 24 (needs print verification)',
    tradition: 'sephardic',
    verificationLevel: 'unverified_reference',
    editorialSummary: {
      ka: 'მეორადი ცნობის მიხედვით, რავ ბენ-ციონ აბა შაული (ორ ლეციონი, ნაწილი I, ორახ ხაიმი, სიმანი 24-ის ბოლო — ზუსტი ადგილი გადასამოწმებელია) განიხილავს ერთჯერადი შეფუთვის სახით გაყიდულ მინის ქილებს (მაგ. ყავის ქილებს) და აყენებს პრინციპს, რომ თუ საგანს თავდაპირველად არ ჰქონდა დამოუკიდებელი ჭურჭლის სტატუსი და იგი მხოლოდ მოგვიანებით, ებრაელის საკუთრებაში შეიძინა, ტვილის ვალდებულება არ წარმოიშობა. ღვინის ბოთლზე ამ პრინციპის გავრცელება წარმოადგენს ანალოგიას და არა პირდაპირ ციტირებულ გადაწყვეტილებას.',
      he: 'על פי סיכום משני, הרב בן ציון אבא שאול (שו״ת אור לציון ח״א או״ח סוף סימן כ״ד — טעון בדיקה מול הדפוס) דן בצנצנות זכוכית הנמכרות כאריזה חד-פעמית (כגון צנצנות קפה), ועל פי העיקרון המיוחס לו, אם החפץ לא הוגדר ככלי עצמאי בעת הקנייה וקיבל מעמד כלי רק ברשות ישראל, אינו חייב בטבילה. החלת עיקרון זה על בקבוק יין היא היקש אנלוגי בלבד ולא פסק ישיר מאומת.',
      en: 'Per secondary editorial notes, Rabbi Ben-Zion Abba Shaul (Or LeTzion, Part I, Orach Chayim, end of siman 24 — location pending print verification) reportedly addresses disposable glass packaging (such as coffee jars) with the principle that an item lacking vessel status when purchased that acquires vessel status only in Jewish ownership does not incur immersion obligation. Applying that principle to a wine bottle is an analogy extension, not a verified direct ruling.',
    },
    verificationNote: {
      ka: 'დაუდასტურებელი მითითება: სრული ორიგინალური ტექსტი სეფარიაზე არ არის ხელმისაწვდომი. ბეჭდურ გამოცემაში გადასამოწმებელია ზუსტი სიმანი, პუნქტი და ღვინის ბოთლზე პირდაპირი მითითების არსებობა (ამჟამად ეს მხოლოდ ანალოგიით გავრცელებაა).',
      he: 'הפניה לא מאומתת: הטקסט המקורי אינו זמין בספריא. יש לבדוק במהדורה המודפסת את הסימן והסעיף המדויקים והאם בקבוק יין נדון במפורש או כהיקש אנלוגי בלבד.',
      en: 'UNVERIFIED REFERENCE: Original text is unavailable on Sefaria. Verify exact siman/seif, wording, and whether wine bottles are addressed directly (vs. analogy from packaging) in the printed edition.',
    },
    verificationProvenance: 'Secondary research note from user-provided halachic study log; NOT yet checked against printed edition.',
    verificationDate: '2026-12-29',
    pendingVerification: [
      'Verify exact volume, section, and siman/seif in printed Or LeTzion',
      'Check original Hebrew wording verbatim (do not quote until verified)',
      'Confirm whether wine bottles are discussed directly or only by analogy from glass packaging/coffee jars',
    ],
    pendingVerificationByLang: {
      ka: [
        'ბეჭდურ ორ ლეციონში გადასამოწმებელია ზუსტი ტომი, განყოფილება, სიმანი და პუნქტი',
        'გადასამოწმებელია ორიგინალი ივრითული ფორმულირება (დამოწმებამდე პირდაპირი ციტატა დაუშვებელია)',
        'დასადგენია, ღვინის ბოთლი პირდაპირ არის განხილული თუ მხოლოდ მინის შეფუთვის ანალოგიით',
      ],
      he: [
        'לאמת כרך, חלק, סימן וסעיף מדויקים באור לציון המודפס',
        'לבדוק את הנוסח העברי המקורי מילה במילה (אין לצטט לפני אימות)',
        'לוודא אם בקבוק יין נדון ישירות או רק בהיקש מצנצנות אריזה/קפה',
      ],
      en: [
        'Verify exact volume, section, and siman/seif in printed Or LeTzion',
        'Check original Hebrew wording verbatim (do not quote until verified)',
        'Confirm whether wine bottles are discussed directly or only by analogy from glass packaging/coffee jars',
      ],
    },
    directCaseMatch: false,
    isAnalogyExtension: true,
    authorityRank: 82,
    matchPatterns: [
      /ორ\s*ლეციონ|אור\s*לציון|or\s*le?tzion|ohr\s*le?tzion|აბა\s*შაულ|אבא\s*שאול|abba\s*shaul|ბოთლ|bottle|packaging|შეფუთ|אריז|ქილ|jar|სეფარდ|ספרד|sephard/i,
    ],
    topicTags: ['tevilat_keilim'],
  },
  {
    id: 'yabia-omer-yd-7-9',
    work: 'Yabia Omer',
    heWork: 'שו״ת יביע אומר',
    displayTitleByLang: {
      ka: 'შუთ იაბია ომერი, ნაწილი VII, იორე დეყა, სიმანი 9',
      he: 'שו״ת יביע אומר, חלק ז׳, יורה דעה, סימן ט׳',
      en: 'Yabia Omer, Part VII, Yoreh Deah 9',
    },
    author: 'Rabbi Ovadia Yosef',
    heAuthor: 'הרב עובדיה יוסף',
    authorByLang: {
      ka: 'რავ ოვადია იოსეფი',
      he: 'הרב עובדיה יוסף',
      en: 'Rabbi Ovadia Yosef',
    },
    canonicalRef: 'Yabia Omer, Part VII, Yoreh Deah 9 (unverified print lead)',
    heRef: 'שו״ת יביע אומר, חלק ז׳, יורה דעה, סימן ט׳',
    volume: 'Part VII, Yoreh Deah',
    locationLabel: 'Siman 9 (exact seif pending print verification)',
    tradition: 'sephardic',
    verificationLevel: 'unverified_reference',
    editorialSummary: {
      ka: 'მეორადი მითითების თანახმად, რავ ოვადია იოსეფის შუთ იაბია ომერში (ნაწილი VII, იორე დეყა, სიმანი 9 — ზუსტი პუნქტი და ტექსტი გადასამოწმებელია) განხილულია ჭურჭლისა და შეფუთვის ან შესანახი კონტეინერების ტვილასთან დაკავშირებული სეფარდული პოზიციები. ზუსტი დასკვნა — კონკრეტულად ეხება თუ არა იგი დაცლილ ღვინის ბოთლს ან მინის შესანახ ჭურჭელს — ორიგინალთან გადამოწმების გარეშე არ უნდა ჩაითვალოს დადასტურებულად.',
      he: 'על פי הפניה משנית, בשו״ת יביע אומר (חלק ז׳, יורה דעה, סימן ט׳ — הסעיף המדויק והנוסח טעונים בדיקה מול הדפוס) נדונים היבטים של טבילת כלים ואריזות/כלי אחסון בפסיקה הספרדית. אין לקבוע שהתשובה פוסקת ישירות על בקבוק יין ריק או כלי זכוכית לאחסון פירות ללא בדיקה במקור המודפס.',
      en: 'Per secondary reference notes, Yabia Omer (Part VII, Yoreh Deah, siman 9 — exact seif and wording pending print verification) is cited as a lead for Sephardic analysis of vessel immersion, packaging, and storage containers. Do not assert its exact conclusion on emptied wine bottles or glass fruit-storage vessels without checking the original printed responsum.',
    },
    verificationNote: {
      ka: 'დაუდასტურებელი მითითება: იაბია ომერი არ არის სრულად ხელმისაწვდომი სეფარიაზე. გადასამოწმებელია ზუსტი პუნქტი, ორიგინალი ტექსტი და ეხება თუ არა იგი უშუალოდ ღვინის ბოთლს.',
      he: 'הפניה לא מאומתת: שו״ת יביע אומר אינו זמין במלואו בספריא. יש לבדוק את הסעיף המדויק, הנוסח המקורי והאם הוא עוסק ישירות בבקבוק יין או במקרה דומה.',
      en: 'UNVERIFIED REFERENCE: Yabia Omer is not fully digitized on Sefaria. Verify exact seif, original Hebrew text, and whether wine bottles are directly addressed in print.',
    },
    verificationProvenance: 'Secondary research note from user-provided halachic study log; NOT yet checked against printed edition.',
    verificationDate: '2026-12-29',
    pendingVerification: [
      'Verify exact seif and conclusion in printed Yabia Omer Part VII, Yoreh Deah 9',
      'Check whether emptied wine bottles and dedicated glass storage vessels are treated separately',
      'Verify exact original Hebrew text before quoting or citing as settled Sephardic ruling',
    ],
    pendingVerificationByLang: {
      ka: [
        'ბეჭდურ იაბია ომერში (ნაწილი VII, იორე დეყა, სიმანი 9) გადასამოწმებელია ზუსტი პუნქტი და დასკვნა',
        'დასადგენია, განცალკევებულადაა თუ არა განხილული დაცლილი ღვინის ბოთლი და მინის შესანახი ჭურჭელი',
        'ორიგინალი ტექსტის დამოწმებამდე არ უნდა წარმოჩინდეს როგორც დადასტურებული სეფარდული პსაკი',
      ],
      he: [
        'לאמת סעיף ומסקנה מדויקים ביביע אומר חלק ז׳ יורה דעה סימן ט׳ המודפס',
        'לבדוק האם בקבוקי יין ריקים וכלי אחסון מזכוכית נידונים בנפרד',
        'לאמת את הנוסח העברי המקורי לפני ציטוט או ייחוס כפסק ספרדי מוחלט',
      ],
      en: [
        'Verify exact seif and conclusion in printed Yabia Omer Part VII, Yoreh Deah 9',
        'Check whether emptied wine bottles and dedicated glass storage vessels are treated separately',
        'Verify exact original Hebrew text before quoting or citing as settled Sephardic ruling',
      ],
    },
    directCaseMatch: false,
    isAnalogyExtension: true,
    authorityRank: 82,
    matchPatterns: [
      /იაბია\s*ომერ|יביע\s*אומר|yabia\s*omer|ოვადია|עובדיה|ovadia|სეფარდ|ספרד|sephard|ბოთლ|bottle|storage|შენახ|ხილ|fruit/i,
    ],
    topicTags: ['tevilat_keilim'],
  },
  {
    id: 'igrot-moshe-yd-2-40',
    work: 'Igrot Moshe',
    heWork: 'שו״ת אגרות משה',
    displayTitleByLang: {
      ka: 'შუთ იგროთ მოშე, იორე დეყა II, სიმანი 40',
      he: 'שו״ת אגרות משה, יורה דעה חלק ב׳, סימן מ׳',
      en: 'Igrot Moshe, Yoreh Deah II, siman 40',
    },
    author: 'Rabbi Moshe Feinstein',
    heAuthor: 'הרב משה פיינשטיין',
    authorByLang: {
      ka: 'რავ მოშე ფაინშტაინი',
      he: 'הרב משה פיינשטיין',
      en: 'Rabbi Moshe Feinstein',
    },
    canonicalRef: 'Igrot Moshe, Yoreh Deah II, siman 40 (unverified print lead)',
    heRef: 'שו״ת אגרות משה, יורה דעה חלק ב׳, סימן מ׳',
    volume: 'Yoreh Deah II',
    locationLabel: 'Siman 40 (pending print verification)',
    tradition: 'ashkenazi',
    verificationLevel: 'unverified_reference',
    editorialSummary: {
      ka: 'მეორადი მითითების მიხედვით, რავ მოშე ფაინშტაინი (იგროთ მოშე, იორე დეყა II, სიმანი 40 — ზუსტი ტექსტი გადასამოწმებელია) ხშირად მოიხმობა შეფუთვისა და ერთჯერადი ბოთლების შემდგომი გამოყენების შემამსუბუქებელ ანალიზში. ორიგინალთან გადამოწმების გარეშე, ამ პოზიციის დეტალური ფორმულირება და ბოთლის ზუსტი კატეგორიზაცია დაუდასტურებლად უნდა დარჩეს.',
      he: 'על פי הפניה משנית, שו״ת אגרות משה (יורה דעה ח״ב, סימן מ׳ — הנוסח המדויק טעון בדיקה מול הדפוס) מוזכר בהקשר להקלה בבקבוקים/אריזות שנועדו למוצר ולא ככלי עצמאי. ללא בדיקה במקור המודפס אין להציג את נימוקיו כציטוט מאומת.',
      en: 'Per secondary references, Igrot Moshe (Yoreh Deah II, siman 40 — exact text pending print verification) is commonly cited in lenient discussions of product packaging and bottles later reused. Without checking the printed responsum, its exact reasoning and scope remain unverified.',
    },
    verificationNote: {
      ka: 'დაუდასტურებელი მითითება: იგროთ მოშე არ არის ხელმისაწვდომი სეფარიაზე ამ მითითებით. გადაამოწმეთ ზუსტი ტექსტი და გავრცელების საზღვრები ბეჭდურ გამოცემაში.',
      he: 'הפניה לא מאומתת: אגרות משה אינו זמין בספריא תחת הפניה זו. יש לבדוק את הנוסח וההגבלות במהדורה המודפסת.',
      en: 'UNVERIFIED REFERENCE: Igrot Moshe is not indexed in Sefaria under this ref. Verify exact Hebrew text and scope in the printed edition.',
    },
    verificationProvenance: 'Secondary research note from user-provided halachic study log; NOT yet checked against printed edition.',
    verificationDate: '2026-12-29',
    pendingVerification: [
      'Verify exact text of Igrot Moshe Yoreh Deah II, siman 40 in print',
      'Confirm whether the responsum distinguishes one-time vs. repeated bottle reuse',
    ],
    pendingVerificationByLang: {
      ka: [
        'ბეჭდურ იგროთ მოშეში (იორე დეყა II, სიმანი 40) გადასამოწმებელია ზუსტი ტექსტი',
        'დასადგენია, განასხვავებს თუ არა პასუხი ერთჯერად და მრავალჯერად ხელახალ გამოყენებას',
      ],
      he: [
        'לאמת את הנוסח המדויק של אגרות משה יורה דעה חלק ב׳ סימן מ׳ במהדורה המודפסת',
        'לוודא אם התשובה מבחינה בין שימוש חוזר חד-פעמי לשימוש קבוע',
      ],
      en: [
        'Verify exact text of Igrot Moshe Yoreh Deah II, siman 40 in print',
        'Confirm whether the responsum distinguishes one-time vs. repeated bottle reuse',
      ],
    },
    directCaseMatch: false,
    isAnalogyExtension: true,
    authorityRank: 82,
    matchPatterns: [
      /იგროთ\s*მოშე|אגרות\s*משה|igrot\s*moshe|iggerot\s*moshe|ფაინშტაინ|פיינשטיין|feinstein|აშკენაზ|אשכנז|ashkenaz|ბოთლ|bottle|packaging|შეფუთ/i,
    ],
    topicTags: ['tevilat_keilim'],
  },
  {
    id: 'igrot-moshe-yd-3-22',
    work: 'Igrot Moshe',
    heWork: 'שו״ת אגרות משה',
    displayTitleByLang: {
      ka: 'შუთ იგროთ მოშე, იორე დეყა III, სიმანი 22',
      he: 'שו״ת אגרות משה, יורה דעה חלק ג׳, סימן כ״ב',
      en: 'Igrot Moshe, Yoreh Deah III, siman 22',
    },
    author: 'Rabbi Moshe Feinstein',
    heAuthor: 'הרב משה פיינשטיין',
    authorByLang: {
      ka: 'რავ მოშე ფაინშტაინი',
      he: 'הרב משה פיינשטיין',
      en: 'Rabbi Moshe Feinstein',
    },
    canonicalRef: 'Igrot Moshe, Yoreh Deah III, siman 22 (unverified print lead)',
    heRef: 'שו״ת אגרות משה, יורה דעה חלק ג׳, סימן כ״ב',
    volume: 'Yoreh Deah III',
    locationLabel: 'Siman 22 (pending print verification)',
    tradition: 'ashkenazi',
    verificationLevel: 'unverified_reference',
    editorialSummary: {
      ka: 'მეორადი მითითების მიხედვით, იგროთ მოშე, იორე დეყა III, სიმანი 22 (გადასამოწმებელია ბეჭდურ გამოცემაში) განიხილავს საკვებისა და ხილის შესანახი ჭურჭლისა და სასუფრე ჭურჭლის კატეგორიათა განსხვავებას. ზუსტი პოზიცია და პრაქტიკული დასკვნა ორიგინალთან უნდა გადამოწმდეს.',
      he: 'על פי הפניה משנית, אגרות משה (יורה דעה ח״ג, סימן כ״ב — טעון בדיקה מול הדפוס) נזכר בהקשר להבחנה בין כלי אחסון לפירות ומזון לבין כלי סעודה המוגשים לשולחן. יש לאמת את היקף ההכרעה במקור.',
      en: 'Per secondary notes, Igrot Moshe (Yoreh Deah III, siman 22 — pending print verification) is referenced regarding distinctions between food/fruit storage vessels and table-serving vessels (kli seudah). Confirm its exact ruling and scope in the printed edition.',
    },
    verificationNote: {
      ka: 'დაუდასტურებელი მითითება: საჭიროებს ბეჭდურ გამოცემაში გადამოწმებას.',
      he: 'הפניה לא מאומתת: טעון בדיקה במהדורה המודפסת.',
      en: 'UNVERIFIED REFERENCE: Requires verification against the printed edition.',
    },
    verificationProvenance: 'Secondary research note from user-provided halachic study log; NOT yet checked against printed edition.',
    verificationDate: '2026-12-29',
    pendingVerification: [
      'Verify exact text and scope of Igrot Moshe Yoreh Deah III, siman 22 in print',
      'Check distinction between storage-only vs. table-serving vessels',
    ],
    pendingVerificationByLang: {
      ka: [
        'ბეჭდურ იგროთ მოშეში (იორე დეყა III, სიმანი 22) გადასამოწმებელია ზუსტი ტექსტი და თემატიკის შესაბამისობა',
        'დასადგენია, როგორ განასხვავებს მხოლოდ შესანახ და სუფრაზე მისართმევ ჭურჭელს',
      ],
      he: [
        'לאמת את הנוסח וההיקף המדויק של אגרות משה יורה דעה חלק ג׳ סימן כ״ב בדפוס',
        'לבדוק את ההבחנה בין כלי אחסון בלבד לכלי הגשה לשולחן',
      ],
      en: [
        'Verify exact text and scope of Igrot Moshe Yoreh Deah III, siman 22 in print',
        'Check distinction between storage-only vs. table-serving vessels',
      ],
    },
    directCaseMatch: false,
    isAnalogyExtension: true,
    authorityRank: 83,
    matchPatterns: [
      /storage|სათავს|კარად|ხილ|fruit|כלי\s*סעודה|table|მაგიდ|სუფრ|იგროთ\s*მოშე|אגרות\s*משה|igrot\s*moshe|iggerot\s*moshe/i,
    ],
    topicTags: ['tevilat_keilim'],
  },
  {
    id: 'minchat-shlomo-tevilat-keilim-lead',
    work: 'Minchat Shlomo',
    heWork: 'שו״ת מנחת שלמה',
    displayTitleByLang: {
      ka: 'შუთ მინხათ შლომო — საკვლევი მითითება შეფუთვისა და ტვილის თემაზე',
      he: 'שו״ת מנחת שלמה — הפניה בנושא טבילת אריזות וכלים',
      en: 'Minchat Shlomo — packaging & vessel reuse lead',
    },
    author: 'Rabbi Shlomo Zalman Auerbach',
    heAuthor: 'הרב שלמה זלמן אויערבך',
    authorByLang: {
      ka: 'რავ შლომო ზალმან აუერბახი',
      he: 'הרב שלמה זלמן אויערבך',
      en: 'Rabbi Shlomo Zalman Auerbach',
    },
    canonicalRef: 'Minchat Shlomo — Tevilat Keilim packaging lead (siman unverified)',
    heRef: 'שו״ת מנחת שלמה — הפניה בנושא טבילת אריזות וכלים',
    tradition: 'ashkenazi',
    verificationLevel: 'unverified_reference',
    editorialSummary: {
      ka: 'დამატებითი საკვლევი მითითება: მინხათ შლომო მოხმობილია შეფუთვისა და ხელახალი გამოყენების საკითხის კვლევისას, თუმცა კონკრეტული სიმანი და პუნქტი არ არის დადასტურებული და გამოგონილი არ არის.',
      he: 'הפניה למחקר נוסף: שו״ת מנחת שלמה הוזכר בספרות הדיון על טבילת אריזות ושימוש חוזר, אך הסימן והסעיף המדויקים טרם אומתו ולא הומצאו.',
      en: 'Secondary research lead: Minchat Shlomo is noted as a relevant collection to consult on packaging and vessel-reuse immersion, with no siman or seif asserted pending original-source verification.',
    },
    verificationNote: {
      ka: 'დაუდასტურებელი მითითება (სიმანი გადასამოწმებელია): არ გამოიყენოთ როგორც საბოლოო დადასტურებული ციტატა.',
      he: 'הפניה לא מאומתת (ללא סימן מאומת): אין להסתמך עליה כציטוט מאומת.',
      en: 'UNVERIFIED REFERENCE (siman not yet verified): Do not treat as a verified citation or settled ruling.',
    },
    verificationProvenance: 'Named secondary collection lead from user study log; no siman/seif claimed.',
    verificationDate: '2026-12-29',
    pendingVerification: [
      'Locate exact volume, siman, and seif in printed Minchat Shlomo',
      'Verify original Hebrew text before citing any specific ruling',
    ],
    pendingVerificationByLang: {
      ka: [
        'ბეჭდურ მინხათ შლომოში მოსაძებნია ზუსტი ტომი, სიმანი და პუნქტი',
        'კონკრეტული გადაწყვეტილების მოყვანამდე გადასამოწმებელია ორიგინალი ივრითული ტექსტი',
      ],
      he: [
        'לאתר כרך, סימן וסעיף מדויקים במנחת שלמה המודפס',
        'לאמת את הנוסח העברי המקורי לפני ציטוט פסק כלשהו',
      ],
      en: [
        'Locate exact volume, siman, and seif in printed Minchat Shlomo',
        'Verify original Hebrew text before citing any specific ruling',
      ],
    },
    directCaseMatch: false,
    isAnalogyExtension: true,
    authorityRank: 86,
    matchPatterns: [
      /მინხათ\s*შლომო|מנחת\s*שלמה|minchat\s*shlomo|აუერბახ|אויערבך|auerbach|ბოთლ|bottle|packaging|შეფუთ/i,
    ],
    topicTags: ['tevilat_keilim'],
  },
  {
    id: 'avnei-nezer-tevilat-keilim-lead',
    work: 'Avnei Nezer',
    heWork: 'שו״ת אבני נזר',
    displayTitleByLang: {
      ka: 'შუთ ავნე ნეზერი — საკვლევი მითითება ტვილათ ქელიმზე',
      he: 'שו״ת אבני נזר — הפניה כללית לטבילת כלים',
      en: 'Avnei Nezer — Tevilat Keilim lead',
    },
    author: 'Rabbi Avraham Bornsztain',
    heAuthor: 'הרב אברהם בורנשטיין',
    authorByLang: {
      ka: 'რავ ავრაჰამ ბორნშტაინი',
      he: 'הרב אברהם בורנשטיין',
      en: 'Rabbi Avraham Bornsztain',
    },
    canonicalRef: 'Avnei Nezer — Tevilat Keilim lead (siman unverified)',
    heRef: 'שו״ת אבני נזר — הפניה כללית לטבילת כלים',
    tradition: 'ashkenazi',
    verificationLevel: 'unverified_reference',
    editorialSummary: {
      ka: 'დამატებითი საკვლევი მითითება: ავნე ნეზერი ნახსენებია ტვილათ ქელიმის კონცეპტუალური საკითხების კონტექსტში, თუმცა კონკრეტული სიმანი, პუნქტი და თემატიკის პირდაპირი შესაბამისობა გადამოწმებას საჭიროებს.',
      he: 'הפניה למחקר נוסף: שו״ת אבני נזר הוזכר בדיון הרחב על טבילת כלים, אך הסימן, הסעיף וההתאמה הישירה למקרה זה טרם אומתו.',
      en: 'Secondary research lead: Avnei Nezer was noted in broader Tevilat Keilim research; exact siman, seif, and direct relevance to bottle/storage reuse still require verification.',
    },
    verificationNote: {
      ka: 'დაუდასტურებელი მითითება: სიმანი და თემატიკის პირდაპირი შესაბამისობა გადასამოწმებელია.',
      he: 'הפניה לא מאומתת: הסימן והנוסח טרם אומתו.',
      en: 'UNVERIFIED REFERENCE (siman and direct relevance unverified).',
    },
    verificationProvenance: 'Named secondary collection lead from user study log; no siman/seif claimed.',
    verificationDate: '2026-12-29',
    pendingVerification: [
      'Locate exact volume, siman, and seif in printed Avnei Nezer',
      'Verify relevance to glass packaging / reuse before citing a position',
    ],
    pendingVerificationByLang: {
      ka: [
        'ბეჭდურ ავნე ნეზერში მოსაძებნია ზუსტი ტომი, სიმანი და პუნქტი',
        'პოზიციის მოყვანამდე გადასამოწმებელია მინის შეფუთვასთან და ხელახალ გამოყენებასთან კავშირი',
      ],
      he: [
        'לאתר כרך, סימן וסעיף מדויקים באבני נזר המודפס',
        'לוודא רלוונטיות לאריזות זכוכית ושימוש חוזר לפני ייחוס עמדה',
      ],
      en: [
        'Locate exact volume, siman, and seif in printed Avnei Nezer',
        'Verify relevance to glass packaging / reuse before citing a position',
      ],
    },
    directCaseMatch: false,
    isAnalogyExtension: true,
    authorityRank: 88,
    matchPatterns: [/ავნე\s*ნეზერ|אבני\s*נזר|avnei\s*nezer/i],
    topicTags: ['tevilat_keilim'],
  },
  {
    id: 'chelkat-yaakov-tevilat-keilim-lead',
    work: 'Chelkat Yaakov',
    heWork: 'שו״ת חלקת יעקב',
    displayTitleByLang: {
      ka: 'შუთ ხელკათ იაკოვი — საკვლევი მითითება ტვილათ ქელიმზე',
      he: 'שו״ת חלקת יעקב — הפניה כללית לטבילת כלים',
      en: 'Chelkat Yaakov — Tevilat Keilim lead',
    },
    author: 'Rabbi Mordechai Yaakov Breisch',
    heAuthor: 'הרב מרדכי יעקב ברייש',
    authorByLang: {
      ka: 'რავ მორდეხაი იააკოვ ბრაიში',
      he: 'הרב מרדכי יעקב ברייש',
      en: 'Rabbi Mordechai Yaakov Breisch',
    },
    canonicalRef: 'Chelkat Yaakov — Tevilat Keilim lead (siman unverified)',
    heRef: 'שו״ת חלקת יעקב — הפניה כללית לטבילת כלים',
    tradition: 'ashkenazi',
    verificationLevel: 'unverified_reference',
    editorialSummary: {
      ka: 'დამატებითი საკვლევი მითითება: ხელკათ იაკოვი ნახსენებია ტვილათ ქელიმისა და თანამედროვე შეფუთვის კონტექსტში, თუმცა კონკრეტული სიმანი, პუნქტი და ტექსტი ბეჭდურ გამოცემაში გადასამოწმებელია.',
      he: 'הפניה למחקר נוסף: שו״ת חלקת יעקב הוזכר בהקשר לטבילת כלים ואריזות, אך הסימן והנוסח המדויקים טעונים בדיקה מול הדפוס.',
      en: 'Secondary research lead: Chelkat Yaakov was noted in Tevilat Keilim packaging discussions; exact siman, seif, and wording require verification in print.',
    },
    verificationNote: {
      ka: 'დაუდასტურებელი მითითება: სიმანი და ზუსტი ტექსტი გადასამოწმებელია.',
      he: 'הפניה לא מאומתת: הסימן והנוסח טרם אומתו.',
      en: 'UNVERIFIED REFERENCE (siman and wording unverified).',
    },
    verificationProvenance: 'Named secondary collection lead from user study log; no siman/seif claimed.',
    verificationDate: '2026-12-29',
    pendingVerification: [
      'Locate exact volume, siman, and seif in printed Chelkat Yaakov',
      'Verify exact Hebrew text before asserting a ruling',
    ],
    pendingVerificationByLang: {
      ka: [
        'ბეჭდურ ხელკათ იაკოვში მოსაძებნია ზუსტი ტომი, სიმანი და პუნქტი',
        'გადაწყვეტილების მოყვანამდე გადასამოწმებელია ორიგინალი ივრითული ტექსტი',
      ],
      he: [
        'לאתר כרך, סימן וסעיף מדויקים בחלקת יעקב המודפס',
        'לאמת את הנוסח העברי המקורי לפני הצגת פסק',
      ],
      en: [
        'Locate exact volume, siman, and seif in printed Chelkat Yaakov',
        'Verify exact Hebrew text before asserting a ruling',
      ],
    },
    directCaseMatch: false,
    isAnalogyExtension: true,
    authorityRank: 88,
    matchPatterns: [/ხელკათ\s*იაკოვ|חלקת\s*יעקב|chelkat\s*yaakov/i],
    topicTags: ['tevilat_keilim'],
  },
];

function entryToRetrievedSource(
  entry: OfflineResponsaEntry,
  index: number,
  lang: TorahAiLang,
): RetrievedTorahSource {
  return {
    sourceId: `S${index + 1}`,
    corpus: 'acharonim',
    canonicalRef: entry.canonicalRef,
    heRef: entry.heRef,
    book: entry.work,
    siman: entry.siman,
    volume: entry.volume,
    author: entry.authorByLang[lang] || entry.author,
    heAuthor: entry.heAuthor,
    authorByLang: entry.authorByLang,
    displayTitleByLang: entry.displayTitleByLang,
    tradition: entry.tradition,
    rulingKind: entry.isAnalogyExtension ? 'disputed' : 'commentary',
    sourceLayer: 'interpretation',
    authorityRank: entry.authorityRank,
    heText: entry.verifiedHeText,
    enText: entry.editorialSummary.en,
    kaText: entry.editorialSummary.ka,
    sourceUrl: '',
    retrievalOrigin: 'offline_reference',
    verificationLevel: entry.verificationLevel,
    evidenceStatus: 'UNVERIFIED_REFERENCE',
    directCaseMatch: false,
    attributionVerified: false,
    conclusionVerified: false,
    verificationNote: entry.verificationNote[lang],
    verificationProvenance: entry.verificationProvenance,
    verificationDate: entry.verificationDate,
    pendingVerification: [...(entry.pendingVerificationByLang[lang] ?? entry.pendingVerification)],
    isAnalogyExtension: entry.isAnalogyExtension,
    score: entry.directCaseMatch ? 0.72 : 0.62,
  };
}

/**
 * Returns relevant offline responsa reference leads (defaulting strictly to UNVERIFIED REFERENCE
 * when original primary text is unavailable on Sefaria). Never triggers on unrelated topics.
 */
export function matchOfflineResponsaReferences(
  query: string,
  scope: TorahTopicScope,
  lang: TorahAiLang = 'ka',
): RetrievedTorahSource[] {
  if (scope === 'torah' || scope === 'kabbalah') return [];
  const clean = query.trim();
  if (!clean) return [];
  if (!TEVILAT_KEILIM_TOPIC_RE.test(clean)) return [];

  const matched = TORAH_OFFLINE_REFERENCES.filter((entry) =>
    entry.matchPatterns.some((re) => re.test(clean)),
  );

  const selected =
    matched.length > 0
      ? matched
      : TORAH_OFFLINE_REFERENCES.filter((e) =>
          ['or-letzion-oc-1-24-packaging', 'yabia-omer-yd-7-9', 'igrot-moshe-yd-2-40'].includes(
            e.id,
          ),
        );

  return selected.slice(0, 3).map((entry, idx) => entryToRetrievedSource(entry, idx, lang));
}
