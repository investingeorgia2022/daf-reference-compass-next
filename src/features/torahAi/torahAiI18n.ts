import type {
  TorahAiLang,
  TorahPositionBasis,
  TorahRulingKind,
  TorahStudyLevel,
  TorahStudyMode,
  TorahTopicScope,
  TorahVerificationStatus,
} from './torahAiTypes';

export interface TorahAiStrings {
  tabLabel: string;
  title: string;
  subtitle: string;
  newSession: string;
  history: string;
  sources: string;
  savedRefs: string;
  progressTab: string;
  close: string;
  signIn: string;
  signOut: string;
  signInPromptTitle: string;
  signInPromptBody: string;
  signInRequiredToSave: string;
  emailPlaceholder: string;
  passwordPlaceholder: string;
  sendMagicLink: string;
  magicLinkSent: string;
  signUp: string;
  inputPlaceholder: string;
  teacherInputPlaceholder: string;
  send: string;
  stop: string;
  voiceStart: string;
  voiceStop: string;
  voiceListening: string;
  voiceUnsupported: string;
  voiceReadAloud: string;
  voiceStopReading: string;
  voiceTtsUnsupported: string;
  voiceDependencyNote: string;
  copyAnswer: string;
  copied: string;
  saveRef: string;
  saved: string;
  removeRef: string;
  openSource: string;
  openInReader: string;
  openSefaria: string;
  showHebrew: string;
  hideHebrew: string;
  directQuote: string;
  paraphrase: string;
  sephardic: string;
  ashkenazi: string;
  sharedPositions: string;
  disputedPositions: string;
  opinionComparison: string;
  opinionBasisLabels: Record<TorahPositionBasis, string>;
  opinionAuthority: string;
  opinionWork: string;
  opinionLocation: string;
  excerptFromPrimarySource: string;
  excerptMechaberLabel: string;
  excerptRemaLabel: string;
  passageMechaberLabel: string;
  passageRemaLabel: string;
  passageMixedLabel: string;
  attributionUncertainLabel: string;
  unverifiedOpinionLabel: string;
  rulingClassification: string;
  layerBreakdownTitle: string;
  sourceLayerOriginal: string;
  sourceLayerInterpretation: string;
  sourceLayerAiExplanation: string;
  conflictsTitle: string;
  conflictAuthorities: string;
  clarificationTitle: string;
  supportingSources: string;
  droppedSourcesNote: (count: number) => string;
  followUpsTitle: string;
  uncertaintyTitle: string;
  retrievingSources: string;
  sourcesRetrieved: (pg: number, sf: number) => string;
  emptyHistory: string;
  emptySaved: string;
  emptyProgress: string;
  emptySources: string;
  guestNotice: string;
  importGuestPrompt: string;
  importGuestAction: string;
  importGuestDone: (count: number) => string;
  dismiss: string;
  offlineNotice: string;
  disclaimer: string;
  providerLabel: string;
  providerAuto: string;
  openKeySettings: string;
  retry: string;
  deleteSession: string;
  modeLabels: Record<TorahStudyMode, string>;
  levelLabels: Record<TorahStudyLevel, string>;
  levelSelectorLabel: string;
  teacherTitle: string;
  teacherSubtitle: string;
  teacherStartPrompt: string;
  teacherCorrectLabel: string;
  teacherIncompleteLabel: string;
  teacherHintLabel: string;
  teacherRevealAnswer: string;
  teacherFullAnswerLabel: string;
  teacherFollowUpLabel: string;
  teacherPhasePrompt: string;
  teacherPhaseEvaluated: string;
  dailyTitle: string;
  dailySubtitle: string;
  dailyTopicLabel: string;
  dailyLoadLesson: string;
  dailyNextLesson: string;
  dailyPracticalLabel: string;
  dailyComprehensionLabel: string;
  dailyAskFollowUp: string;
  dailySaveProgress: string;
  dailyProgressSaved: string;
  dailyProgressMigrationNote: string;
  dailyInsufficientNote: string;
  dailyCompletedBadge: (done: number, total: number) => string;
  starterQuestions: string[];
  scopes: Record<TorahTopicScope, string>;
  rulingLabels: Record<TorahRulingKind, string>;
  verificationLabels: Record<TorahVerificationStatus, string>;
}

const KA_STRINGS: TorahAiStrings = {
  tabLabel: 'თორის AI',
  title: 'ინტერაქტიული თორის AI რაბი',
  subtitle: 'წყაროებით გადამოწმებული კვლევა თორაში, თალმუდში, ჰალახასა და კაბალაში',
  newSession: 'ახალი საუბარი',
  history: 'ისტორია',
  sources: 'წყაროები',
  savedRefs: 'შენახული',
  progressTab: 'პროგრესი',
  close: 'დახურვა',
  signIn: 'შესვლა',
  signOut: 'გასვლა',
  signInPromptTitle: 'შეინახეთ საუბრები და წყაროები',
  signInPromptBody: 'სტუმრად შეგიძლიათ თავისუფლად დასვათ კითხვები. ისტორიისა და წყაროების შესანახად შედით ანგარიშში.',
  signInRequiredToSave: 'წყაროს შესანახად გთხოვთ შეხვიდეთ ანგარიშში.',
  emailPlaceholder: 'ელფოსტა',
  passwordPlaceholder: 'პაროლი',
  sendMagicLink: 'ბმულით შესვლა',
  magicLinkSent: 'შესვლის ბმული გაიგზავნა თქვენს ელფოსტაზე.',
  signUp: 'რეგისტრაცია',
  inputPlaceholder: 'დასვით კითხვა თორაზე, თალმუდზე, ჰალახაზე ან კაბალაზე...',
  teacherInputPlaceholder: 'დაწერეთ თქვენი პასუხი ან აირჩიეთ სასწავლო თემა...',
  send: 'გაგზავნა',
  stop: 'გაჩერება',
  voiceStart: 'ხმოვანი კითხვა',
  voiceStop: 'ჩაწერის შეწყვეტა',
  voiceListening: 'გისმენთ...',
  voiceUnsupported: 'ხმოვანი შეყვანა ამ ბრაუზერში მიუწვდომელია.',
  voiceReadAloud: 'ხმამაღლა წაკითხვა',
  voiceStopReading: 'წაკითხვის შეწყვეტა',
  voiceTtsUnsupported: 'ხმამაღლა წაკითხვა ამ ბრაუზერში მიუწვდომელია.',
  voiceDependencyNote: 'ხმოვანი შეყვანა და წაკითხვა დამოკიდებულია ბრაუზერის Web Speech ნებართვებზე.',
  copyAnswer: 'კოპირება',
  copied: 'დაკოპირდა',
  saveRef: 'წყაროს შენახვა',
  saved: 'შენახულია',
  removeRef: 'წაშლა',
  openSource: 'გახსნა',
  openInReader: 'დაფზე გახსნა',
  openSefaria: 'Sefaria-ზე გახსნა',
  showHebrew: 'ებრაული ორიგინალი',
  hideHebrew: 'ორიგინალის დამალვა',
  directQuote: 'პირდაპირი ციტატა',
  paraphrase: 'პერიფრაზი',
  sephardic: 'სეფარდული მოსაზრება',
  ashkenazi: 'აშკენაზური მოსაზრება',
  sharedPositions: 'საერთო პოზიციები',
  disputedPositions: 'სადავო პოზიციები',
  opinionComparison: 'ტრადიციების შედარება',
  opinionBasisLabels: {
    explicit: 'პირდაპირ წყაროში',
    inferred: 'დასკვნითი',
  },
  opinionAuthority: 'ავტორიტეტი',
  opinionWork: 'ნაშრომი',
  opinionLocation: 'ადგილი',
  excerptFromPrimarySource: 'ნაწყვეტი დაკავშირებული პირველწყაროდან',
  excerptMechaberLabel: 'მეხაბერის (შულხან არუხი) ტექსტი',
  excerptRemaLabel: 'რემ״ა-ს (הגה) დამატება',
  passageMechaberLabel: 'შეიცავს მეხაბერის (შულხან არუხი) ტექსტს',
  passageRemaLabel: 'შეიცავს რემ״ა-ს (הגה) კომენტარს',
  passageMixedLabel: 'შერეული მონაკვეთი: მეხაბერი და რემ״ა (הגה)',
  attributionUncertainLabel: 'ავტორობის მიკუთვნება დაუზუსტებელია — გადაამოწმეთ წყაროში',
  unverifiedOpinionLabel: 'დაუდასტურებელი შეჯამება — დამხმარე წყარო არ არის მიბმული',
  rulingClassification: 'ჰალახური კლასიფიკაცია',
  layerBreakdownTitle: 'წყაროსა და განმარტების ფენები',
  sourceLayerOriginal: 'პირველწყარო',
  sourceLayerInterpretation: 'გვიანდელი კომენტარი',
  sourceLayerAiExplanation: 'AI-ის ახსნა',
  conflictsTitle: 'აზრთა სხვადასხვაობა და ავტორიტეტები',
  conflictAuthorities: 'მხარეები',
  clarificationTitle: 'დამაზუსტებელი კითხვა',
  supportingSources: 'დამხმარე წყაროები',
  droppedSourcesNote: (count) => `მოშორდა ${count} დაუდასტურებელი მითითება.`,
  followUpsTitle: 'შემდეგი კითხვები',
  uncertaintyTitle: 'წყაროს გადამოწმების შენიშვნა',
  retrievingSources: 'ვამოწმებ გადამოწმებულ წყაროებს...',
  sourcesRetrieved: (pg, sf) =>
    pg > 0 && sf > 0
      ? `ნაპოვნია ${pg} ბაზიდან · ${sf} Sefaria-დან`
      : pg > 0
        ? `ნაპოვნია ${pg} წყარო ბაზიდან`
        : sf > 0
          ? `ნაპოვნია ${sf} წყარო Sefaria-დან`
          : 'პირდაპირი წყარო ვერ მოიძებნა',
  emptyHistory: 'შენახული საუბრები ჯერ არ არის.',
  emptySaved: 'შენახული წყაროები ჯერ არ არის.',
  emptyProgress: 'გაკვეთილების პროგრესი ჯერ არ არის შენახული.',
  emptySources: 'დასვით კითხვა და აქ გამოჩნდება გადამოწმებული წყაროების ბარათები.',
  guestNotice: 'სტუმრის რეჟიმი — საუბარი მხოლოდ მეხსიერებაშია და არ ინახება ავტომატურად',
  importGuestPrompt: 'გსურთ სტუმრის მიმდინარე საუბრის იმპორტი თქვენს ანგარიშში?',
  importGuestAction: 'საუბრის იმპორტი',
  importGuestDone: (count) => `იმპორტირებულია ${count} შეტყობინება.`,
  dismiss: 'დამალვა',
  offlineNotice: 'ინტერნეტკავშირი გაწყდა — გადამოწმებული წყაროების ჩატვირთვა შეზღუდულია.',
  disclaimer: 'AI სასწავლო თანამგზავრია და არ ცვლის ცოცხალი რაბის (პოსეკის) გადაწყვეტილებას.',
  providerLabel: 'პროვაიდერი',
  providerAuto: 'ავტო',
  openKeySettings: 'AI გასაღების პარამეტრები',
  retry: 'ხელახლა ცდა',
  deleteSession: 'საუბრის წაშლა',
  modeLabels: {
    qa: 'კითხვა-პასუხი',
    teacher: 'ხავრუთა მასწავლებელი',
    daily_halachot: '2 ჰალახა დღეში',
  },
  levelLabels: {
    beginner: 'დამწყები',
    intermediate: 'საშუალო',
    advanced: 'გაღრმავებული',
  },
  levelSelectorLabel: 'სწავლის დონე',
  teacherTitle: 'ჭკვიანი ხავრუთა მასწავლებელი',
  teacherSubtitle: 'ჯერ წყარო და კითხვა, შემდეგ შეფასება და მინიშნება სრული პასუხის ჩვენებამდე',
  teacherStartPrompt: 'დავიწყოთ გადამოწმებული წყაროთი',
  teacherCorrectLabel: 'რა იყო სწორი',
  teacherIncompleteLabel: 'რა საჭიროებს დაზუსტებას',
  teacherHintLabel: 'მინიშნება',
  teacherRevealAnswer: 'სრული პასუხის ჩვენება',
  teacherFullAnswerLabel: 'სრული პასუხი',
  teacherFollowUpLabel: 'შემდეგი ღრმა კითხვა',
  teacherPhasePrompt: 'კითხვა სტუდენტს',
  teacherPhaseEvaluated: 'პასუხის შეფასება',
  dailyTitle: 'ორი ჰალახა ყოველდღე',
  dailySubtitle: 'ორი გადამოწმებული ჰალახა ორიგინალი ტექსტით, პრაქტიკული დასკვნებითა და შემოწმების კითხვებით',
  dailyTopicLabel: 'გაკვეთილის თემა',
  dailyLoadLesson: 'გაკვეთილის დაწყება',
  dailyNextLesson: 'შემდეგი გაკვეთილი',
  dailyPracticalLabel: 'პრაქტიკული მნიშვნელობა',
  dailyComprehensionLabel: 'შემოწმების კითხვა',
  dailyAskFollowUp: 'კითხვის დასმა ამ ჰალახაზე',
  dailySaveProgress: 'პროგრესის შენახვა',
  dailyProgressSaved: 'პროგრესი შენახულია.',
  dailyProgressMigrationNote: 'პროგრესის შესანახად საჭიროა Stage 3 მონაცემთა ბაზის მიგრაცია.',
  dailyInsufficientNote: 'ამ თემაზე გადამოწმებული ჰალახური წყაროები არასაკმარისია; დასკვნა არ გამოიგონება.',
  dailyCompletedBadge: (done, total) => `დასრულებულია ${done}/${total}`,
  starterQuestions: [
    'როგორ განსხვავდება სეფარდული და აშკენაზური ტრადიცია შაბათზე საჭმლის გათბობაში (השהיה და חזרה)?',
    'რა განსხვავებაა დინს, მინჰაგს და სეგულას შორის ჰალახურ პრაქტიკაში?',
    'რას ამბობს თალმუდი (Berakhot 2a) საღამოს კრიათ შემა-ს დაწყების დროზე?',
    'როგორ განმარტავს რამბამი და შულხან არუხი კედელზე მეზუზის დაკიდების წესს?',
  ],
  scopes: {
    all: 'ყველა',
    torah: 'თორა',
    talmud: 'თალმუდი',
    halacha: 'ჰალახა',
    rishonim: 'რიშონიმები',
    acharonim: 'ახარონიმები',
    kabbalah: 'კაბალა',
  },
  rulingLabels: {
    din: 'დინი (კანონი)',
    minhag: 'მინჰაგი (ტრადიცია)',
    segulah: 'სეგულა',
    practice: 'რეკომენდებული პრაქტიკა',
    disputed: 'სადავო / გადაუწყვეტელი',
    aggadah: 'აგადა',
    commentary: 'კომენტარი',
  },
  verificationLabels: {
    verified: 'წყაროებით დადასტურებული',
    partial: 'ნაწილობრივ დადასტურებული',
    insufficient: 'არასაკმარისი წყარო',
  },
};

const HE_STRINGS: TorahAiStrings = {
  tabLabel: 'תורה AI',
  title: 'רב AI אינטראקטיבי לתורה',
  subtitle: 'לימוד מבוסס מקורות מאומתים בתורה, תלמוד, הלכה וקבלה',
  newSession: 'שיחה חדשה',
  history: 'היסטוריה',
  sources: 'מקורות',
  savedRefs: 'שמורים',
  progressTab: 'התקדמות',
  close: 'סגירה',
  signIn: 'התחברות',
  signOut: 'התנתקות',
  signInPromptTitle: 'שמירת שיחות ומקורות',
  signInPromptBody: 'ניתן לשאול כאורח בחופשיות. לשמירת היסטוריה ומראי מקומות יש להתחבר.',
  signInRequiredToSave: 'יש להתחבר כדי לשמור מקור.',
  emailPlaceholder: 'אימייל',
  passwordPlaceholder: 'סיסמה',
  sendMagicLink: 'שליחת קישור כניסה',
  magicLinkSent: 'קישור כניסה נשלח לכתובת האימייל שלך.',
  signUp: 'הרשמה',
  inputPlaceholder: 'שאלו שאלה בתורה, גמרא, הלכה, ראשונים, אחרונים או קבלה...',
  teacherInputPlaceholder: 'כתבו את תשובתכם או בחרו סוגיה ללימוד...',
  send: 'שליחה',
  stop: 'עצירה',
  voiceStart: 'קלט קולי',
  voiceStop: 'עצירת הקלטה',
  voiceListening: 'מקשיב...',
  voiceUnsupported: 'קלט קולי אינו נתמך בדפדפן זה.',
  voiceReadAloud: 'הקראה בקול',
  voiceStopReading: 'עצירת הקראה',
  voiceTtsUnsupported: 'הקראה קולית אינה נתמכת בדפדפן זה.',
  voiceDependencyNote: 'קלט קולי והקראה תלויים בהרשאות Web Speech של הדפדפן.',
  copyAnswer: 'העתקה',
  copied: 'הועתק',
  saveRef: 'שמור מקור',
  saved: 'נשמר',
  removeRef: 'הסרה',
  openSource: 'פתיחה',
  openInReader: 'פתח בדף',
  openSefaria: 'פתח בספריא',
  showHebrew: 'טקסט עברי מקורי',
  hideHebrew: 'הסתר מקור',
  directQuote: 'ציטוט ישיר',
  paraphrase: 'פרפרזה',
  sephardic: 'דעה ספרדית',
  ashkenazi: 'דעה אשכנזית',
  sharedPositions: 'עמדות משותפות',
  disputedPositions: 'מחלוקות',
  opinionComparison: 'השוואת ספרדים ואשכנזים',
  opinionBasisLabels: {
    explicit: 'מפורש במקור',
    inferred: 'משוער / מוסק',
  },
  opinionAuthority: 'פוסק',
  opinionWork: 'חיבור',
  opinionLocation: 'מיקום',
  excerptFromPrimarySource: 'קטע מתוך המקור הראשוני המקושר',
  excerptMechaberLabel: 'לשון המחבר (שולחן ערוך)',
  excerptRemaLabel: 'הגהת הרמ״א (הגה)',
  passageMechaberLabel: 'מכיל טקסט של המחבר (שו״ע)',
  passageRemaLabel: 'מכיל הגהת הרמ״א',
  passageMixedLabel: 'קטע משולב: המחבר ורמ״א (הגה)',
  attributionUncertainLabel: 'ייחוס לא ודאי — יש לאמת במקור',
  unverifiedOpinionLabel: 'סיכום לא מאומת — לא קושר מקור תומך',
  rulingClassification: 'סיווג הלכתי',
  layerBreakdownTitle: 'הבחנה בין מקור, פרשנות והסבר',
  sourceLayerOriginal: 'מקור ראשוני',
  sourceLayerInterpretation: 'פרשנות מאוחרת',
  sourceLayerAiExplanation: 'הסבר AI',
  conflictsTitle: 'מחלוקת ופוסקים',
  conflictAuthorities: 'חולקים',
  clarificationTitle: 'שאלת הבהרה',
  supportingSources: 'מקורות תומכים',
  droppedSourcesNote: (count) => `הוסרו ${count} הפניות שלא אומתו.`,
  followUpsTitle: 'שאלות המשך',
  uncertaintyTitle: 'הערת אימות מקורות',
  retrievingSources: 'מחפש ומאמת מקורות...',
  sourcesRetrieved: (pg, sf) =>
    pg > 0 && sf > 0
      ? `נמצאו ${pg} מהמאגר · ${sf} מספריא`
      : pg > 0
        ? `נמצאו ${pg} מקורות מהמאגר`
        : sf > 0
          ? `נמצאו ${sf} מקורות מספריא`
          : 'לא נמצא מקור ישיר',
  emptyHistory: 'אין עדיין שיחות שמורות.',
  emptySaved: 'אין עדיין מקורות שמורים.',
  emptyProgress: 'אין עדיין התקדמות שמורה.',
  emptySources: 'שאלו שאלה כדי לראות כאן כרטיסי מקורות מאומתים.',
  guestNotice: 'מצב אורח — השיחה נשמרת בזיכרון בלבד ואינה נשמרת אוטומטית',
  importGuestPrompt: 'להעביר את שיחת האורח הנוכחית לחשבון שלך?',
  importGuestAction: 'ייבוא שיחה',
  importGuestDone: (count) => `יובאו ${count} הודעות.`,
  dismiss: 'התעלמות',
  offlineNotice: 'אין חיבור לרשת — טעינת מקורות מאומתים מוגבלת כעת.',
  disclaimer: 'כלי לימוד מבוסס AI ואינו תחליף לפסיקת רב מוסמך.',
  providerLabel: 'ספק',
  providerAuto: 'אוטו',
  openKeySettings: 'הגדרות מפתח AI',
  retry: 'נסה שוב',
  deleteSession: 'מחיקת שיחה',
  modeLabels: {
    qa: 'שאלות ותשובות',
    teacher: 'חברותא חכמה',
    daily_halachot: '2 הלכות ביום',
  },
  levelLabels: {
    beginner: 'מתחיל',
    intermediate: 'בינוני',
    advanced: 'מתקדם',
  },
  levelSelectorLabel: 'רמת לימוד',
  teacherTitle: 'מורה חברותא חכמה',
  teacherSubtitle: 'מציג מקור מאומת ושואל שאלה, מעריך תשובה ונותן רמז לפני חשיפת הפתרון המלא',
  teacherStartPrompt: 'התחל ממקור מאומת',
  teacherCorrectLabel: 'מה היה נכון',
  teacherIncompleteLabel: 'מה דורש השלמה',
  teacherHintLabel: 'רמז',
  teacherRevealAnswer: 'הצג תשובה מלאה',
  teacherFullAnswerLabel: 'תשובה מלאה',
  teacherFollowUpLabel: 'שאלת עומק להמשך',
  teacherPhasePrompt: 'שאלה ללומד',
  teacherPhaseEvaluated: 'הערכת תשובה',
  dailyTitle: 'שתי הלכות יומיות',
  dailySubtitle: 'שתי הלכות מאומתות עם מקור עברי, השלכות מעשיות ושאלות הבנה',
  dailyTopicLabel: 'נושא השיעור',
  dailyLoadLesson: 'התחל שיעור',
  dailyNextLesson: 'שיעור הבא',
  dailyPracticalLabel: 'משמעות מעשית',
  dailyComprehensionLabel: 'שאלת הבנה',
  dailyAskFollowUp: 'שאל שאלת המשך על הלכה זו',
  dailySaveProgress: 'שמור התקדמות',
  dailyProgressSaved: 'ההתקדמות נשמרה.',
  dailyProgressMigrationNote: 'שמירת התקדמות דורשת החלת מיגרציית Stage 3 במסד הנתונים.',
  dailyInsufficientNote: 'אין די מקורות מאומתים לנושא זה; לא נפסקה הלכה ללא מקור.',
  dailyCompletedBadge: (done, total) => `הושלם ${done}/${total}`,
  starterQuestions: [
    'מה ההבדל בין פסיקה ספרדית לאשכנזית בהחזרה ושהיה בשבת?',
    'מה ההבדל בין דין, מנהג וסגולה בהלכה למעשה?',
    'מה דנה הגמרא (ברכות ב׳ א׳) לגבי זמן קריאת שמע של ערבית?',
    'כיצד מבואר ברמב״ם ובשולחן ערוך דין קביעת מזוזה?',
  ],
  scopes: {
    all: 'הכל',
    torah: 'תורה',
    talmud: 'תלמוד',
    halacha: 'הלכה',
    rishonim: 'ראשונים',
    acharonim: 'אחרונים',
    kabbalah: 'קבלה',
  },
  rulingLabels: {
    din: 'דין',
    minhag: 'מנהג',
    segulah: 'סגולה',
    practice: 'הנהגה מומלצת',
    disputed: 'מחלוקת / לא הוכרע',
    aggadah: 'אגדה',
    commentary: 'פרשנות',
  },
  verificationLabels: {
    verified: 'מאומת במקורות',
    partial: 'אימות חלקי',
    insufficient: 'ראיות לא מספיקות',
  },
};

const EN_STRINGS: TorahAiStrings = {
  tabLabel: 'Torah AI',
  title: 'Interactive Torah AI Rabbi',
  subtitle: 'Retrieval-grounded study across Torah, Talmud, Halacha, and Kabbalah',
  newSession: 'New Session',
  history: 'History',
  sources: 'Sources',
  savedRefs: 'Saved',
  progressTab: 'Progress',
  close: 'Close',
  signIn: 'Sign In',
  signOut: 'Sign Out',
  signInPromptTitle: 'Save sessions and references',
  signInPromptBody: 'Ask freely as a guest. Sign in to save conversation history and bookmark verified sources.',
  signInRequiredToSave: 'Please sign in to save references.',
  emailPlaceholder: 'Email',
  passwordPlaceholder: 'Password',
  sendMagicLink: 'Send Magic Link',
  magicLinkSent: 'A sign-in link has been sent to your email.',
  signUp: 'Create Account',
  inputPlaceholder: 'Ask a question on Torah, Talmud, Halacha, Rishonim, Acharonim, or Kabbalah...',
  teacherInputPlaceholder: 'Write your answer or start a guided passage...',
  send: 'Ask',
  stop: 'Stop',
  voiceStart: 'Voice input',
  voiceStop: 'Stop recording',
  voiceListening: 'Listening...',
  voiceUnsupported: 'Voice input is not supported in this browser.',
  voiceReadAloud: 'Read aloud',
  voiceStopReading: 'Stop reading',
  voiceTtsUnsupported: 'Read-aloud speech synthesis is not supported in this browser.',
  voiceDependencyNote: 'Voice input and read-aloud depend on browser Web Speech API support and permissions.',
  copyAnswer: 'Copy',
  copied: 'Copied',
  saveRef: 'Save source',
  saved: 'Saved',
  removeRef: 'Remove',
  openSource: 'Open',
  openInReader: 'Open in reader',
  openSefaria: 'Open on Sefaria',
  showHebrew: 'Original Hebrew',
  hideHebrew: 'Hide Hebrew',
  directQuote: 'Direct quotation',
  paraphrase: 'Paraphrase',
  sephardic: 'Sephardic view',
  ashkenazi: 'Ashkenazi view',
  sharedPositions: 'Shared positions',
  disputedPositions: 'Disputed positions',
  opinionComparison: 'Sephardic & Ashkenazi Comparison',
  opinionBasisLabels: {
    explicit: 'Explicit in source',
    inferred: 'Inferred',
  },
  opinionAuthority: 'Authority',
  opinionWork: 'Work',
  opinionLocation: 'Location',
  excerptFromPrimarySource: 'Excerpt from linked primary source',
  excerptMechaberLabel: 'Mechaber (Shulchan Arukh) text',
  excerptRemaLabel: 'Rema (הגה) gloss',
  passageMechaberLabel: 'Contains Mechaber (Shulchan Arukh) text',
  passageRemaLabel: 'Contains Rema (הגה) gloss',
  passageMixedLabel: 'Combined passage: Mechaber & Rema (הגה)',
  attributionUncertainLabel: 'Attribution uncertain — verify in source',
  unverifiedOpinionLabel: 'Unverified summary — no supporting source linked',
  rulingClassification: 'Halachic Classification',
  layerBreakdownTitle: 'Source, Interpretation & AI Layers',
  sourceLayerOriginal: 'Original source',
  sourceLayerInterpretation: 'Later interpretation',
  sourceLayerAiExplanation: 'AI explanation',
  conflictsTitle: 'Disagreements & Authorities',
  conflictAuthorities: 'Authorities',
  clarificationTitle: 'Clarifying question',
  supportingSources: 'Primary sources',
  droppedSourcesNote: (count) => `${count} unverified reference(s) removed.`,
  followUpsTitle: 'Follow-up Questions',
  uncertaintyTitle: 'Source Verification Note',
  retrievingSources: 'Searching verified sources...',
  sourcesRetrieved: (pg, sf) =>
    pg > 0 && sf > 0
      ? `${pg} from corpus · ${sf} from Sefaria`
      : pg > 0
        ? `${pg} from corpus`
        : sf > 0
          ? `${sf} from Sefaria`
          : 'No direct verified source found',
  emptyHistory: 'No saved sessions yet.',
  emptySaved: 'No saved references yet.',
  emptyProgress: 'No saved lesson progress yet.',
  emptySources: 'Ask a question to inspect verified source cards here.',
  guestNotice: 'Guest mode — conversation stays in memory only and is not saved automatically',
  importGuestPrompt: 'Import your current guest conversation into your signed-in account?',
  importGuestAction: 'Import conversation',
  importGuestDone: (count) => `Imported ${count} messages.`,
  dismiss: 'Dismiss',
  offlineNotice: 'You appear to be offline — live source verification is unavailable.',
  disclaimer: 'AI study companion only — not a substitute for a qualified posek.',
  providerLabel: 'Provider',
  providerAuto: 'Auto',
  openKeySettings: 'AI Key Settings',
  retry: 'Retry',
  deleteSession: 'Delete session',
  modeLabels: {
    qa: 'Q&A Study',
    teacher: 'Smart Chavruta',
    daily_halachot: '2 Halachot Daily',
  },
  levelLabels: {
    beginner: 'Beginner',
    intermediate: 'Intermediate',
    advanced: 'Advanced',
  },
  levelSelectorLabel: 'Study level',
  teacherTitle: 'Smart Chavruta Teacher',
  teacherSubtitle: 'Presents a verified source, asks a question, evaluates your reply, and hints before revealing the full answer',
  teacherStartPrompt: 'Start with a verified source',
  teacherCorrectLabel: 'What was correct',
  teacherIncompleteLabel: 'What was incomplete',
  teacherHintLabel: 'Hint',
  teacherRevealAnswer: 'Reveal full answer',
  teacherFullAnswerLabel: 'Full answer',
  teacherFollowUpLabel: 'Deeper follow-up',
  teacherPhasePrompt: 'Question for student',
  teacherPhaseEvaluated: 'Evaluation',
  dailyTitle: 'Two Halachot Daily',
  dailySubtitle: 'Two verified Halachot with original Hebrew, practical implications, and comprehension checks',
  dailyTopicLabel: 'Lesson topic',
  dailyLoadLesson: 'Load lesson',
  dailyNextLesson: 'Next lesson',
  dailyPracticalLabel: 'Practical implications',
  dailyComprehensionLabel: 'Comprehension check',
  dailyAskFollowUp: 'Ask about this Halacha',
  dailySaveProgress: 'Save progress',
  dailyProgressSaved: 'Progress saved.',
  dailyProgressMigrationNote: 'Saving progress requires the Stage 3 database migration.',
  dailyInsufficientNote: 'Insufficient verified sources for this topic — no ruling is fabricated.',
  dailyCompletedBadge: (done, total) => `Completed ${done}/${total}`,
  starterQuestions: [
    'How do Sephardic and Ashkenazi rulings compare on reheating food on Shabbat?',
    'What distinguishes Din, Minhag, and Segulah in Jewish practice?',
    'What does Berakhot 2a discuss regarding the time for evening Shema?',
    'How do the Rambam and Shulchan Arukh rule on placing a mezuzah?',
  ],
  scopes: {
    all: 'All',
    torah: 'Torah',
    talmud: 'Talmud',
    halacha: 'Halacha',
    rishonim: 'Rishonim',
    acharonim: 'Acharonim',
    kabbalah: 'Kabbalah',
  },
  rulingLabels: {
    din: 'Din (Law)',
    minhag: 'Minhag (Custom)',
    segulah: 'Segulah',
    practice: 'Recommended practice',
    disputed: 'Disputed / Unresolved',
    aggadah: 'Aggadah',
    commentary: 'Commentary',
  },
  verificationLabels: {
    verified: 'Verified in sources',
    partial: 'Partially verified',
    insufficient: 'Insufficient evidence',
  },
};

export function getTorahAiStrings(lang: TorahAiLang): TorahAiStrings {
  if (lang === 'he') return HE_STRINGS;
  if (lang === 'en') return EN_STRINGS;
  return KA_STRINGS;
}

export function isTorahRtlLang(lang: TorahAiLang): boolean {
  return lang === 'he';
}
