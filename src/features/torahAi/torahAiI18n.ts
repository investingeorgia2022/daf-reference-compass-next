import type {
  TorahAiLang,
  TorahPositionBasis,
  TorahPracticalOutcome,
  TorahRulingKind,
  TorahSourceVerificationLevel,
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
  voiceReadKa: string;
  voiceReadHe: string;
  voiceAudioLoading: string;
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
  openExternalSefaria: string;
  originCorpus: string;
  originSefaria: string;
  originOfflineRef: string;
  verificationLevelLabels: Record<TorahSourceVerificationLevel, string>;
  analogyExtensionLabel: string;
  printVerificationRequired: string;
  pendingVerificationLabel: string;
  editorialSummaryLabel: string;
  showSummary: string;
  hideSummary: string;
  practicalOutcomeLabels: Record<TorahPracticalOutcome, string>;
  chapterShort: string;
  simanPrefix: string;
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
  sourcesRetrieved: (pg: number, sf: number, off?: number) => string;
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
  // Stage 5 additions
  historicalLabel: string;
  continueLearningTitle: string;
  continueLearningResume: string;
  continueLearningIncomplete: string;
  deepStudyTitle: string;
  deepStudySubtitle: string;
  deepStudyLayersTitle: string;
  deepStudyLayerLabels: {
    tanakh: string;
    mishnah: string;
    talmud: string;
    geonim: string;
    rishonim: string;
    shulchan_aruch: string;
    acharonim: string;
    responsa: string;
    kabbalah: string;
  };
  compareTitle: string;
  compareSubtitle: string;
  structuredTitle: string;
  structuredSubtitle: string;
  structuredStepLabel: (step: number, total: number) => string;
  structuredSteps: string[];
  structuredNextStep: string;
  structuredPrevStep: string;
  structuredStartTopic: string;
  structuredDifficultTerms: string;
  structuredCommentaries: string;
  structuredCompareInterpretations: string;
  structuredComprehensionLabel: string;
  structuredAnswerPlaceholder: string;
  structuredEvaluateBtn: string;
  structuredCompleteBtn: string;
  structuredSavedMsg: string;
  structuredTranslationLabel: string;
  structuredNoTranslationNote: string;
  bookmarkQuestion: string;
  questionBookmarked: string;
  bookmarkedQuestionsTab: string;
  emptyBookmarks: string;
  knowledgeNavBtn: string;
  knowledgeNavTitle: string;
  knowledgeNavSubtitle: string;
  knowledgeSearchPlaceholder: string;
  knowledgeCategories: {
    all: string;
    topics: string;
    books: string;
    tractates: string;
    halacha: string;
    primary: string;
    commentaries: string;
  };
  knowledgeRelated: string;
  knowledgeOpenSource: string;
  knowledgeAskRabbi: string;
  knowledgeDeepStudy: string;
  knowledgeCompare: string;
  knowledgeStructured: string;
  knowledgeLoading: string;
  knowledgeNoResults: string;
  knowledgeLoadError: string;
  profileBtn: string;
  profileTitle: string;
  profileSubtitle: string;
  profileGuestNote: string;
  profileStreakDays: string;
  profileCompletedLessons: string;
  profileAccuracy: string;
  profileLevel: string;
  profileTopicsStudied: string;
  profileSavedSources: string;
  profileSavedQuestions: string;
  profileSavedDiscussions: string;
  profileRecommendedTitle: string;
  profileHistoryTitle: string;
  profileNoRecommendations: string;
  profileNoTopics: string;
  profileCorrectIncorrect: (correct: number, incorrect: number) => string;
  chavrutaStudyTab: string;
  chavrutaStudyTitle: string;
  chavrutaLookupPlaceholder: string;
  chavrutaLookupBtn: string;
  chavrutaHighlightPlaceholder: string;
  chavrutaHighlightBtn: string;
  chavrutaHighlightsTitle: string;
  chavrutaNoHighlights: string;
  chavrutaAskAboutPassage: string;
  chavrutaCompareOpinions: string;
  chavrutaShareNotePlaceholder: string;
  chavrutaShareNoteBtn: string;
  chavrutaSaveDiscussion: string;
  chavrutaDiscussionSaved: string;
  chavrutaResumeTitle: string;
  chavrutaNoSavedDiscussions: string;
  chavrutaMigrationNote: string;
  chavrutaLoadDiscussion: string;
  chavrutaDeleteDiscussion: string;
  chavrutaSignInNote: string;
  // Premium redesign chrome labels
  navDashboard: string;
  navTorah: string;
  navChavruta: string;
  navAiRabbi: string;
  navHalacha: string;
  navSettings: string;
  navAdmin: string;
  navAccount: string;
  brandSubtitle: string;
  myQuestionsTitle: string;
  myQuestionsEmpty: string;
  welcomeHeadline: string;
  welcomeSubtitle: string;
  statusOnline: string;
  statusOffline: string;
  statusSourceGrounded: string;
  footerTagline: string;
  toggleThemeLight: string;
  toggleThemeDark: string;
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
  voiceReadKa: 'ქართული აუდიო',
  voiceReadHe: 'ებრაული აუდიო',
  voiceAudioLoading: 'იტვირთება აუდიო...',
  voiceStopReading: 'წაკითხვის შეწყვეტა',
  voiceTtsUnsupported: 'ხმამაღლა წაკითხვა ამ ბრაუზერში მიუწვდომელია.',
  voiceDependencyNote: 'ხმოვანი წაკითხვა იყენებს აპის TTS სერვისს ბრაუზერის Web Speech რეზერვით.',
  copyAnswer: 'კოპირება',
  copied: 'დაკოპირდა',
  saveRef: 'წყაროს შენახვა',
  saved: 'შენახულია',
  removeRef: 'წაშლა',
  openSource: 'გახსნა',
  openInReader: 'დაფზე გახსნა',
  openSefaria: 'სეფარიაში გახსნა',
  openExternalSefaria: 'გარე საიტზე გახსნა (sefaria.org)',
  originCorpus: 'შიდა ბაზა',
  originSefaria: 'სეფარია',
  originOfflineRef: 'ოფლაინ მითითება',
  verificationLevelLabels: {
    verified_primary_text: 'დადასტურებული პირველწყარო',
    verified_editorial_summary: 'დადასტურებული რედაქციული შეჯამება',
    unverified_reference: 'დაუდასტურებელი მითითება',
  },
  analogyExtensionLabel: 'ანალოგიით გაფართოება',
  printVerificationRequired: 'საჭიროა ბეჭდურ გამოცემაში გადამოწმება',
  pendingVerificationLabel: 'გადასამოწმებელია',
  editorialSummaryLabel: 'რედაქციული შეჯამება (არა პირდაპირი ციტატა)',
  showSummary: 'შეჯამების ნახვა',
  hideSummary: 'შეჯამების დამალვა',
  practicalOutcomeLabels: {
    required_with_bracha: 'სავალდებულოა კურთხევით',
    stringent_without_bracha: 'სიმკაცრის წესით — კურთხევის გარეშე',
    exempt: 'თავისუფალია',
    needs_clarification: 'საჭიროებს დამატებით ფაქტების დაზუსტებას',
    unresolved: 'გადაუწყვეტელი — არასაკმარისი დადასტურებული მტკიცებულება',
  },
  chapterShort: 'თავი',
  simanPrefix: 'სიმანი',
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
  excerptMechaberLabel: 'მეხაბერის (შულხან ყარუხი) ტექსტი',
  excerptRemaLabel: 'რემას (შენიშვნა) დამატება',
  passageMechaberLabel: 'შეიცავს მეხაბერის (შულხან ყარუხი) ტექსტს',
  passageRemaLabel: 'შეიცავს რემას (შენიშვნა) კომენტარს',
  passageMixedLabel: 'შერეული მონაკვეთი: მეხაბერი და რემა (შენიშვნა)',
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
  sourcesRetrieved: (pg, sf, off = 0) => {
    const parts: string[] = [];
    if (pg > 0) parts.push(`${pg} ბაზიდან`);
    if (sf > 0) parts.push(`${sf} სეფარიიდან`);
    if (off > 0) parts.push(`${off} დაუდასტურებელი ოფლაინ მითითება`);
    if (parts.length === 0) return 'პირდაპირი წყარო ვერ მოიძებნა';
    if (pg === 0 && sf === 0 && off > 0) {
      return `პირდაპირი პირველწყარო ვერ მოიძებნა · ${off} დაუდასტურებელი ოფლაინ მითითება`;
    }
    return `ნაპოვნია ${parts.join(' · ')}`;
  },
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
    deep_study: 'სიღრმისეული სწავლა',
    compare_opinions: 'აზრთა შედარება',
    structured_study: 'გიდიანი სწავლა',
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
    'რას ამბობს თალმუდი (ბერახოთი 2ა) საღამოს კრიათ შემა-ს დაწყების დროზე?',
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
  historicalLabel: 'ისტორიული / განმარტებითი ცნობა',
  continueLearningTitle: 'სწავლის გაგრძელება',
  continueLearningResume: 'გაგრძელება',
  continueLearningIncomplete: 'დაუსრულებელი გაკვეთილი',
  deepStudyTitle: 'სიღრმისეული მრავალშრიანი სწავლა',
  deepStudySubtitle: 'თემის კვლევა თანახიდან, მიშნიდან, ბავლი/იერუშალმიდან გეონიმებისა და რიშონიმების გავლით, შულხან არუხამდე, ახარონიმებამდე და რესპონსებამდე; კაბალა ცალკე განიხილება, როცა რელევანტურია',
  deepStudyLayersTitle: 'წყაროების შრეები',
  deepStudyLayerLabels: {
    tanakh: 'თანახი',
    mishnah: 'მიშნა',
    talmud: 'თალმუდი (ბავლი / იერუშალმი)',
    geonim: 'გეონიმები',
    rishonim: 'რიშონიმები',
    shulchan_aruch: 'შულხან არუხი და რემა',
    acharonim: 'ახარონიმები',
    responsa: 'რესპონსები',
    kabbalah: 'კაბალისტური წყაროები',
  },
  compareTitle: 'აზრთა შედარება (სეფარდული და აშკენაზური)',
  compareSubtitle: 'მხოლოდ გადამოწმებული წყაროებით დადასტურებული განსხვავებები და საერთო პოზიციები',
  structuredTitle: 'სტრუქტურირებული თორის სწავლა',
  structuredSubtitle: '9-ნაბიჯიანი გიდიანი პროცესი: წყარო, თარგმანი, ტერმინები, კომენტარები, შემოწმება და პროგრესი',
  structuredStepLabel: (step, total) => `ნაბიჯი ${step} / ${total}`,
  structuredSteps: [
    'თემის არჩევა',
    'პირველწყარო',
    'ებრაული და თარგმანი',
    'რთული ტერმინები',
    'კომენტარები',
    'ინტერპრეტაციების შედარება',
    'გაგების კითხვა',
    'პასუხის შეფასება',
    'პროგრესის შენახვა',
  ],
  structuredNextStep: 'შემდეგი ნაბიჯი',
  structuredPrevStep: 'წინა ნაბიჯი',
  structuredStartTopic: 'გაკვეთილის დაწყება',
  structuredDifficultTerms: 'რთული ტერმინები',
  structuredCommentaries: 'შესაბამისი კომენტარები',
  structuredCompareInterpretations: 'ინტერპრეტაციების შედარება',
  structuredComprehensionLabel: 'გაგების შესამოწმებელი კითხვა',
  structuredAnswerPlaceholder: 'დაწერეთ თქვენი პასუხი შეფასებისთვის...',
  structuredEvaluateBtn: 'პასუხის შეფასება',
  structuredCompleteBtn: 'გაკვეთილის დასრულებად შენახვა',
  structuredSavedMsg: 'გაკვეთილის პროგრესი შენახულია.',
  structuredTranslationLabel: 'თარგმანი / AI განმარტება',
  structuredNoTranslationNote: 'თარგმანი გამოჩნდება წყაროს ჩატვირთვის შემდეგ.',
  bookmarkQuestion: 'კითხვის შენახვა',
  questionBookmarked: 'შენახულია',
  bookmarkedQuestionsTab: 'კითხვები',
  emptyBookmarks: 'შენახული კითხვები ჯერ არ არის.',
  knowledgeNavBtn: 'ბიბლიოთეკა',
  knowledgeNavTitle: 'თორის ცოდნის ნავიგაცია',
  knowledgeNavSubtitle: 'დაკავშირებული თემები, წიგნები, ტრაქტატები, ჰალახური საკითხები და კომენტარები',
  knowledgeSearchPlaceholder: 'მოძებნეთ თემა, ტრაქტატი ან სიმანი...',
  knowledgeCategories: {
    all: 'ყველა',
    topics: 'თემები',
    books: 'წიგნები და თავები',
    tractates: 'ტრაქტატები და დაფები',
    halacha: 'ჰალახური საკითხები',
    primary: 'პირველწყაროები',
    commentaries: 'კომენტარები',
  },
  knowledgeRelated: 'დაკავშირებული წყაროები',
  knowledgeOpenSource: 'წყაროს ნახვა',
  knowledgeAskRabbi: 'ჰკითხე რაბის',
  knowledgeDeepStudy: 'სიღრმისეული',
  knowledgeCompare: 'შედარება',
  knowledgeStructured: 'გიდიანი გაკვეთილი',
  knowledgeLoading: 'იტვირთება გადამოწმებული წყაროები...',
  knowledgeNoResults: 'შესაბამისი ჩანაწერი ვერ მოიძებნა.',
  knowledgeLoadError: 'წყაროს ჩატვირთვა ვერ მოხერხდა.',
  profileBtn: 'ჩემი პროგრესი',
  profileTitle: 'პერსონალური სწავლის პროგრესი',
  profileSubtitle: 'მხოლოდ თქვენს ანგარიშში რეალურად შენახული სწავლის შედეგები',
  profileGuestNote: 'სწავლის სტატისტიკის, სტრიქის და შენახული კითხვების სანახავად შედით ანგარიშში.',
  profileStreakDays: 'ყოველდღიური სერია',
  profileCompletedLessons: 'დასრულებული გაკვეთილები',
  profileAccuracy: 'სიზუსტე',
  profileLevel: 'სწავლის დონე',
  profileTopicsStudied: 'შესწავლილი თემები',
  profileSavedSources: 'შენახული წყაროები',
  profileSavedQuestions: 'შენახული კითხვები',
  profileSavedDiscussions: 'ხავრუთას დისკუსიები',
  profileRecommendedTitle: 'რეკომენდებული შემდეგი გაკვეთილები',
  profileHistoryTitle: 'სწავლის ისტორია',
  profileNoRecommendations: 'ჯერ არ არის რეკომენდაციები.',
  profileNoTopics: 'ჯერ არცერთი თემა არ არის ჩაწერილი.',
  profileCorrectIncorrect: (correct, incorrect) => `${correct} სწორი · ${incorrect} არასწორი`,
  chavrutaStudyTab: 'სწავლა',
  chavrutaStudyTitle: 'ჭკვიანი ხავრუთა — წყაროს განხილვა',
  chavrutaLookupPlaceholder: 'მაგ: ბერახოთი 2ა ან შულხან არუხი ორახ ხაიმი 253',
  chavrutaLookupBtn: 'მოძებნა',
  chavrutaHighlightPlaceholder: 'მონიშნეთ სიტყვა ან ფრაზა გასარჩევად...',
  chavrutaHighlightBtn: 'მონიშვნა',
  chavrutaHighlightsTitle: 'მონიშნული ფრაგმენტები',
  chavrutaNoHighlights: 'ჯერ არცერთი ფრაგმენტი არ არის მონიშნული.',
  chavrutaAskAboutPassage: 'ჰკითხე AI რაბის',
  chavrutaCompareOpinions: 'აზრების შედარება',
  chavrutaShareNotePlaceholder: 'გააზიარეთ კითხვა ან ინტერპრეტაცია...',
  chavrutaShareNoteBtn: 'გაზიარება',
  chavrutaSaveDiscussion: 'დისკუსიის შენახვა',
  chavrutaDiscussionSaved: 'დისკუსია შენახულია.',
  chavrutaResumeTitle: 'შენახული სესიების გაგრძელება',
  chavrutaNoSavedDiscussions: 'შენახული ხავრუთას დისკუსიები ჯერ არ არის.',
  chavrutaMigrationNote: 'დისკუსიების შენახვა საჭიროებს Stage 5 მონაცემთა ბაზის მიგრაციას.',
  chavrutaLoadDiscussion: 'გახსნა',
  chavrutaDeleteDiscussion: 'წაშლა',
  chavrutaSignInNote: 'დისკუსიების შესანახად შედით ანგარიშში.',
  navDashboard: 'მთავარი',
  navTorah: 'თორა',
  navChavruta: 'ხავრუთა',
  navAiRabbi: 'AI რაბი',
  navHalacha: 'ჰალახა',
  navSettings: 'პარამეტრები',
  navAdmin: 'ადმინი',
  navAccount: 'ანგარიში',
  brandSubtitle: 'სწავლა · კითხვა · აღმოჩენა',
  myQuestionsTitle: 'ჩემი კითხვები',
  myQuestionsEmpty: 'აქ გამოჩნდება თქვენი კითხვების ისტორია',
  welcomeHeadline: 'კეთილი იყოს თქვენი მობრძანება თორა AI-ში!',
  welcomeSubtitle: 'დასვით თქვენი კითხვა და მიიღეთ სარწმუნო, წყაროებზე დაფუძნებული პასუხი.',
  statusOnline: 'ონლაინი',
  statusOffline: 'ოფლაინი',
  statusSourceGrounded: 'წყაროებზე დაფუძნებული პასუხები',
  footerTagline: 'სიბრძნე ყოველ დღე',
  toggleThemeLight: 'ნათელი რეჟიმი',
  toggleThemeDark: 'მუქი რეჟიმი',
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
  voiceReadKa: 'שמע בגאורגית',
  voiceReadHe: 'שמע בעברית',
  voiceAudioLoading: 'טוען שמע...',
  voiceStopReading: 'עצירת הקראה',
  voiceTtsUnsupported: 'הקראה קולית אינה נתמכת בדפדפן זה.',
  voiceDependencyNote: 'ההקראה משתמשת בשירות השמע של האפליקציה עם גיבוי Web Speech.',
  copyAnswer: 'העתקה',
  copied: 'הועתק',
  saveRef: 'שמור מקור',
  saved: 'נשמר',
  removeRef: 'הסרה',
  openSource: 'פתיחה',
  openInReader: 'פתח בדף',
  openSefaria: 'פתח בספריא',
  openExternalSefaria: 'פתיחה באתר החיצוני (sefaria.org)',
  originCorpus: 'מאגר פנימי',
  originSefaria: 'ספריא',
  originOfflineRef: 'הפניה לא מקוונת',
  verificationLevelLabels: {
    verified_primary_text: 'טקסט ראשוני מאומת',
    verified_editorial_summary: 'תקציר עריכתי מאומת',
    unverified_reference: 'הפניה לא מאומתת',
  },
  analogyExtensionLabel: 'הרחבה בדרך היקש',
  printVerificationRequired: 'נדרש אימות במהדורה מודפסת',
  pendingVerificationLabel: 'ממתין לאימות',
  editorialSummaryLabel: 'תקציר עריכתי (לא ציטוט ישיר)',
  showSummary: 'הצגת תקציר',
  hideSummary: 'הסתרת תקציר',
  practicalOutcomeLabels: {
    required_with_bracha: 'חייב בברכה',
    stringent_without_bracha: 'להחמיר ללא ברכה',
    exempt: 'פטור',
    needs_clarification: 'נדרשת הבהרת עובדות',
    unresolved: 'לא הוכרע — אין ראיה ראשונית מספקת',
  },
  chapterShort: 'פרק',
  simanPrefix: 'סימן',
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
  sourcesRetrieved: (pg, sf, off = 0) => {
    const parts: string[] = [];
    if (pg > 0) parts.push(`${pg} מהמאגר`);
    if (sf > 0) parts.push(`${sf} מספריא`);
    if (off > 0) parts.push(`${off} הפניות לא מקוונות לא מאומתות`);
    if (parts.length === 0) return 'לא נמצא מקור ישיר';
    if (pg === 0 && sf === 0 && off > 0) {
      return `לא נמצא מקור ראשוני ישיר · ${off} הפניות לא מקוונות לא מאומתות`;
    }
    return `נמצאו ${parts.join(' · ')}`;
  },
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
    deep_study: 'לימוד מעמיק',
    compare_opinions: 'השוואת דעות',
    structured_study: 'לימוד מודרך',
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
  historicalLabel: 'רקע היסטורי / הסבר',
  continueLearningTitle: 'המשך לימוד',
  continueLearningResume: 'המשך',
  continueLearningIncomplete: 'שיעור בתהליך',
  deepStudyTitle: 'לימוד מעמיק רב-שכבתי',
  deepStudySubtitle: 'עיון בסוגיה לאורך הדורות: תנ״ך, משנה, בבלי וירושלמי, גאונים, ראשונים, שו״ע ורמ״א, אחרונים ושו״ת; מקורות קבלה נבחנים בנפרד כשיש לכך רלוונטיות',
  deepStudyLayersTitle: 'שכבות המקורות',
  deepStudyLayerLabels: {
    tanakh: 'תנ״ך',
    mishnah: 'משנה',
    talmud: 'תלמוד (בבלי / ירושלמי)',
    geonim: 'גאונים',
    rishonim: 'ראשונים',
    shulchan_aruch: 'שולחן ערוך ורמ״א',
    acharonim: 'אחרונים',
    responsa: 'שו״ת',
    kabbalah: 'מקורות הקבלה',
  },
  compareTitle: 'השוואת דעות (ספרדים ואשכנזים)',
  compareSubtitle: 'הצגת הבדלים ודעות משותפות רק כאשר מקורות מאומתים תומכים בכך',
  structuredTitle: 'לימוד תורה מובנה',
  structuredSubtitle: 'מסלול מודרך בן 9 שלבים: מקור, תרגום, מונחים, פרשנויות, הערכה ושמירת התקדמות',
  structuredStepLabel: (step, total) => `שלב ${step} מתוך ${total}`,
  structuredSteps: [
    'בחירת נושא',
    'מקור ראשוני',
    'עברית ותרגום',
    'מונחים קשים',
    'מפרשים',
    'השוואת פרשנויות',
    'שאלת הבנה',
    'הערכת תשובה',
    'שמירת התקדמות',
  ],
  structuredNextStep: 'שלב הבא',
  structuredPrevStep: 'שלב קודם',
  structuredStartTopic: 'התחל שיעור',
  structuredDifficultTerms: 'מונחים קשים',
  structuredCommentaries: 'מפרשים רלוונטיים',
  structuredCompareInterpretations: 'השוואת פרשנויות',
  structuredComprehensionLabel: 'שאלת הבנה',
  structuredAnswerPlaceholder: 'כתבו את תשובתכם להערכה...',
  structuredEvaluateBtn: 'בדוק תשובה',
  structuredCompleteBtn: 'שמור כשיעור שהושלם',
  structuredSavedMsg: 'התקדמות השיעור נשמרה.',
  structuredTranslationLabel: 'תרגום / הסבר AI',
  structuredNoTranslationNote: 'התרגום יוצג לאחר טעינת המקור.',
  bookmarkQuestion: 'שמור שאלה',
  questionBookmarked: 'נשמר',
  bookmarkedQuestionsTab: 'שאלות',
  emptyBookmarks: 'אין עדיין שאלות שמורות.',
  knowledgeNavBtn: 'ספרייה',
  knowledgeNavTitle: 'ניווט בידע תורני',
  knowledgeNavSubtitle: 'נושאים, ספרים, מסכתות, הלכות, מקורות ראשוניים ומפרשים מקושרים',
  knowledgeSearchPlaceholder: 'חפשו נושא, מסכת או סימן...',
  knowledgeCategories: {
    all: 'הכל',
    topics: 'נושאים',
    books: 'ספרים ופרקים',
    tractates: 'מסכתות ודפים',
    halacha: 'הלכה',
    primary: 'מקורות ראשוניים',
    commentaries: 'מפרשים',
  },
  knowledgeRelated: 'מקורות קשורים',
  knowledgeOpenSource: 'הצג מקור',
  knowledgeAskRabbi: 'שאל את הרב',
  knowledgeDeepStudy: 'לימוד מעמיק',
  knowledgeCompare: 'השווה דעות',
  knowledgeStructured: 'שיעור מודרך',
  knowledgeLoading: 'טוען מקורות מאומתים...',
  knowledgeNoResults: 'לא נמצאו תוצאות.',
  knowledgeLoadError: 'לא ניתן לטעון את המקור.',
  profileBtn: 'ההתקדמות שלי',
  profileTitle: 'התקדמות לימוד אישית',
  profileSubtitle: 'מבוסס אך ורק על נתוני הלימוד השמורים בחשבונך',
  profileGuestNote: 'התחברו כדי לעקוב אחר רצף הימים, דיוק, שיעורים שהושלמו ושאלות שמורות.',
  profileStreakDays: 'רצף יומי',
  profileCompletedLessons: 'שיעורים שהושלמו',
  profileAccuracy: 'דיוק תשובות',
  profileLevel: 'רמת לימוד',
  profileTopicsStudied: 'נושאים שנלמדו',
  profileSavedSources: 'מקורות שמורים',
  profileSavedQuestions: 'שאלות שמורות',
  profileSavedDiscussions: 'דיוני חברותא',
  profileRecommendedTitle: 'שיעורים מומלצים להמשך',
  profileHistoryTitle: 'היסטוריית לימוד',
  profileNoRecommendations: 'אין עדיין המלצות.',
  profileNoTopics: 'טרם נרשמו נושאים.',
  profileCorrectIncorrect: (correct, incorrect) => `${correct} נכונות · ${incorrect} שגויות`,
  chavrutaStudyTab: 'לימוד',
  chavrutaStudyTitle: 'חברותא חכמה — לימוד מקור',
  chavrutaLookupPlaceholder: 'למשל: ברכות ב׳ א׳ או שו״ע או״ח רנ״ג',
  chavrutaLookupBtn: 'חיפוש',
  chavrutaHighlightPlaceholder: 'הדגישו מילה או משפט לדיון...',
  chavrutaHighlightBtn: 'הדגשה',
  chavrutaHighlightsTitle: 'קטעים מודגשים',
  chavrutaNoHighlights: 'אין עדיין קטעים מודגשים.',
  chavrutaAskAboutPassage: 'שאל רב AI',
  chavrutaCompareOpinions: 'השווה דעות',
  chavrutaShareNotePlaceholder: 'שתפו שאלה או פרשנות...',
  chavrutaShareNoteBtn: 'שיתוף',
  chavrutaSaveDiscussion: 'שמור דיון',
  chavrutaDiscussionSaved: 'הדיון נשמר.',
  chavrutaResumeTitle: 'המשך דיונים שמורים',
  chavrutaNoSavedDiscussions: 'אין עדיין דיוני חברותא שמורים.',
  chavrutaMigrationNote: 'שמירת דיונים דורשת את מיגרציית Stage 5 במסד הנתונים.',
  chavrutaLoadDiscussion: 'טען',
  chavrutaDeleteDiscussion: 'מחיקה',
  chavrutaSignInNote: 'התחברו כדי לשמור ולשחזר דיונים.',
  navDashboard: 'ראשי',
  navTorah: 'תורה',
  navChavruta: 'חברותא',
  navAiRabbi: 'רב AI',
  navHalacha: 'הלכה',
  navSettings: 'הגדרות',
  navAdmin: 'ניהול',
  navAccount: 'חשבון',
  brandSubtitle: 'ללמוד · לשאול · לגלות',
  myQuestionsTitle: 'השאלות שלי',
  myQuestionsEmpty: 'כאן תופיע היסטוריית השאלות שלך',
  welcomeHeadline: 'ברוכים הבאים לתורה AI!',
  welcomeSubtitle: 'שאלו כל שאלה בתורה ובהלכה וקבלו תשובה מבוססת מקורות.',
  statusOnline: 'מקוון',
  statusOffline: 'לא מקוון',
  statusSourceGrounded: 'תשובות מבוססות מקורות',
  footerTagline: 'חוכמה בכל יום',
  toggleThemeLight: 'מצב בהיר',
  toggleThemeDark: 'מצב כהה',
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
  voiceReadKa: 'Georgian audio',
  voiceReadHe: 'Hebrew audio',
  voiceAudioLoading: 'Loading audio...',
  voiceStopReading: 'Stop reading',
  voiceTtsUnsupported: 'Read-aloud speech synthesis is not supported in this browser.',
  voiceDependencyNote: 'Read-aloud uses app TTS audio with browser Web Speech fallback.',
  copyAnswer: 'Copy',
  copied: 'Copied',
  saveRef: 'Save source',
  saved: 'Saved',
  removeRef: 'Remove',
  openSource: 'Open',
  openInReader: 'Open in reader',
  openSefaria: 'Open on Sefaria',
  openExternalSefaria: 'Open on external website (sefaria.org)',
  originCorpus: 'Corpus',
  originSefaria: 'Sefaria',
  originOfflineRef: 'Offline reference',
  verificationLevelLabels: {
    verified_primary_text: 'Verified Primary Text',
    verified_editorial_summary: 'Verified Editorial Summary',
    unverified_reference: 'Unverified Reference',
  },
  analogyExtensionLabel: 'Analogy extension',
  printVerificationRequired: 'Requires print edition verification',
  pendingVerificationLabel: 'Pending verification',
  editorialSummaryLabel: 'Editorial summary (not verbatim quote)',
  showSummary: 'Show summary',
  hideSummary: 'Hide summary',
  practicalOutcomeLabels: {
    required_with_bracha: 'Required with blessing',
    stringent_without_bracha: 'Stringent practice without blessing',
    exempt: 'Exempt',
    needs_clarification: 'Needs factual clarification',
    unresolved: 'Unresolved — insufficient verified evidence',
  },
  chapterShort: 'Ch.',
  simanPrefix: 'Siman',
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
  sourcesRetrieved: (pg, sf, off = 0) => {
    const parts: string[] = [];
    if (pg > 0) parts.push(`${pg} from corpus`);
    if (sf > 0) parts.push(`${sf} from Sefaria`);
    if (off > 0) parts.push(`${off} unverified offline lead(s)`);
    if (parts.length === 0) return 'No direct verified source found';
    if (pg === 0 && sf === 0 && off > 0) {
      return `No direct primary source found · ${off} unverified offline lead(s)`;
    }
    return `${parts.join(' · ')}`;
  },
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
    deep_study: 'Deep Study',
    compare_opinions: 'Compare Opinions',
    structured_study: 'Guided Study',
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
  historicalLabel: 'Historical / explanatory context',
  continueLearningTitle: 'Continue Learning',
  continueLearningResume: 'Resume',
  continueLearningIncomplete: 'In-progress lesson',
  deepStudyTitle: 'Deep Multi-Layer Study',
  deepStudySubtitle: 'Explore a topic across Tanakh, Mishnah, Bavli & Yerushalmi, Geonim, Rishonim, Shulchan Aruch & Rema, Acharonim, and Responsa; treat Kabbalistic sources separately when relevant',
  deepStudyLayersTitle: 'Source Layers',
  deepStudyLayerLabels: {
    tanakh: 'Tanakh',
    mishnah: 'Mishnah',
    talmud: 'Talmud (Bavli / Yerushalmi)',
    geonim: 'Geonim',
    rishonim: 'Rishonim',
    shulchan_aruch: 'Shulchan Aruch & Rema',
    acharonim: 'Acharonim',
    responsa: 'Responsa',
    kabbalah: 'Kabbalistic sources',
  },
  compareTitle: 'Compare Opinions (Sephardic & Ashkenazi)',
  compareSubtitle: 'Distinguishes Sephardic and Ashkenazi approaches only when verified sources support it',
  structuredTitle: 'Structured Torah Study',
  structuredSubtitle: '9-step guided flow: source, translation, terms, commentaries, evaluation, and saved progress',
  structuredStepLabel: (step, total) => `Step ${step} of ${total}`,
  structuredSteps: [
    'Select topic',
    'Original source',
    'Hebrew & translation',
    'Difficult terms',
    'Commentaries',
    'Compare interpretations',
    'Comprehension check',
    'Evaluate response',
    'Save progress',
  ],
  structuredNextStep: 'Next step',
  structuredPrevStep: 'Previous step',
  structuredStartTopic: 'Start lesson',
  structuredDifficultTerms: 'Difficult terms',
  structuredCommentaries: 'Relevant commentaries',
  structuredCompareInterpretations: 'Compare interpretations',
  structuredComprehensionLabel: 'Comprehension question',
  structuredAnswerPlaceholder: 'Write your answer for evaluation...',
  structuredEvaluateBtn: 'Evaluate answer',
  structuredCompleteBtn: 'Save lesson completed',
  structuredSavedMsg: 'Lesson progress saved.',
  structuredTranslationLabel: 'Translation / AI explanation',
  structuredNoTranslationNote: 'Translation appears after loading a verified source.',
  bookmarkQuestion: 'Bookmark question',
  questionBookmarked: 'Bookmarked',
  bookmarkedQuestionsTab: 'Questions',
  emptyBookmarks: 'No bookmarked questions yet.',
  knowledgeNavBtn: 'Library',
  knowledgeNavTitle: 'Torah Knowledge Navigation',
  knowledgeNavSubtitle: 'Connected topics, books, tractates, halachic subjects, primary sources, and commentaries',
  knowledgeSearchPlaceholder: 'Search topic, tractate, or siman...',
  knowledgeCategories: {
    all: 'All',
    topics: 'Topics',
    books: 'Books & Chapters',
    tractates: 'Tractates & Dapim',
    halacha: 'Halachic Subjects',
    primary: 'Primary Sources',
    commentaries: 'Commentaries',
  },
  knowledgeRelated: 'Related sources',
  knowledgeOpenSource: 'View source',
  knowledgeAskRabbi: 'Ask Rabbi',
  knowledgeDeepStudy: 'Deep Study',
  knowledgeCompare: 'Compare',
  knowledgeStructured: 'Guided Lesson',
  knowledgeLoading: 'Loading verified sources...',
  knowledgeNoResults: 'No matching entries found.',
  knowledgeLoadError: 'Could not load source.',
  profileBtn: 'My Progress',
  profileTitle: 'Personal Learning Progress',
  profileSubtitle: 'Computed strictly from real saved activity in your account',
  profileGuestNote: 'Sign in to track daily streak, accuracy, completed lessons, and saved questions.',
  profileStreakDays: 'Daily streak',
  profileCompletedLessons: 'Completed lessons',
  profileAccuracy: 'Accuracy',
  profileLevel: 'Study level',
  profileTopicsStudied: 'Topics studied',
  profileSavedSources: 'Saved sources',
  profileSavedQuestions: 'Bookmarked questions',
  profileSavedDiscussions: 'Chavruta discussions',
  profileRecommendedTitle: 'Recommended next lessons',
  profileHistoryTitle: 'Study history',
  profileNoRecommendations: 'No recommendations yet.',
  profileNoTopics: 'No topics recorded yet.',
  profileCorrectIncorrect: (correct, incorrect) => `${correct} correct · ${incorrect} incorrect`,
  chavrutaStudyTab: 'Study',
  chavrutaStudyTitle: 'Smart Chavruta — Source Study',
  chavrutaLookupPlaceholder: 'e.g. Berakhot 2a or Shulchan Arukh OC 253',
  chavrutaLookupBtn: 'Look up',
  chavrutaHighlightPlaceholder: 'Highlight a word or sentence to discuss...',
  chavrutaHighlightBtn: 'Highlight',
  chavrutaHighlightsTitle: 'Highlighted passages',
  chavrutaNoHighlights: 'No highlighted passages yet.',
  chavrutaAskAboutPassage: 'Ask AI Rabbi',
  chavrutaCompareOpinions: 'Compare opinions',
  chavrutaShareNotePlaceholder: 'Share a question or interpretation...',
  chavrutaShareNoteBtn: 'Share',
  chavrutaSaveDiscussion: 'Save discussion',
  chavrutaDiscussionSaved: 'Discussion saved.',
  chavrutaResumeTitle: 'Resume saved sessions',
  chavrutaNoSavedDiscussions: 'No saved Chavruta discussions yet.',
  chavrutaMigrationNote: 'Saving discussions requires the Stage 5 database migration.',
  chavrutaLoadDiscussion: 'Open',
  chavrutaDeleteDiscussion: 'Delete',
  chavrutaSignInNote: 'Sign in to save and resume discussions.',
  navDashboard: 'Dashboard',
  navTorah: 'Torah',
  navChavruta: 'Chavruta',
  navAiRabbi: 'AI Rabbi',
  navHalacha: 'Halacha',
  navSettings: 'Settings',
  navAdmin: 'Admin',
  navAccount: 'Account',
  brandSubtitle: 'Learn · Ask · Discover',
  myQuestionsTitle: 'My Questions',
  myQuestionsEmpty: 'Your question history will appear here',
  welcomeHeadline: 'Welcome to Torah AI!',
  welcomeSubtitle: 'Ask a Torah or halachic question and receive a source-grounded answer.',
  statusOnline: 'Online',
  statusOffline: 'Offline',
  statusSourceGrounded: 'Source-grounded answers',
  footerTagline: 'Wisdom every day',
  toggleThemeLight: 'Light mode',
  toggleThemeDark: 'Dark mode',
};

export function getTorahAiStrings(lang: TorahAiLang): TorahAiStrings {
  if (lang === 'he') return HE_STRINGS;
  if (lang === 'en') return EN_STRINGS;
  return KA_STRINGS;
}

export function isTorahRtlLang(lang: TorahAiLang): boolean {
  return lang === 'he';
}
