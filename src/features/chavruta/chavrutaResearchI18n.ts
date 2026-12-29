import type { TorahAiLang, TorahEvidenceStatus } from '../torahAi/torahAiTypes';
import type {
  ChavrutaAiRole,
  ChavrutaArgumentStatus,
  ChavrutaQueryArchetype,
  ChavrutaResearchDepth,
  ChavrutaResearchStatus,
} from './chavrutaResearchTypes';

export interface ChavrutaResearchStrings {
  title: string;
  toggleLabel: string;
  close: string;
  reset: string;
  roleLabel: string;
  roleModeratorOnly: string;
  roles: Record<ChavrutaAiRole, string>;
  roleHints: Record<ChavrutaAiRole, string>;
  statuses: Record<ChavrutaResearchStatus, string>;
  archetypes: Record<ChavrutaQueryArchetype, string>;
  depths: Record<ChavrutaResearchDepth, string>;
  evidenceBadges: Record<TorahEvidenceStatus, string>;
  argumentStatuses: Record<ChavrutaArgumentStatus, string>;
  askSectionTitle: string;
  askPlaceholder: string;
  askSubmit: string;
  askRestricted: string;
  activeQuestionLabel: string;
  sourcesTitle: string;
  noSources: string;
  expandText: string;
  collapseText: string;
  openSefaria: string;
  unverifiedWarning: string;
  opinionsTitle: string;
  sephardicLabel: string;
  ashkenaziLabel: string;
  argumentsTitle: string;
  noArguments: string;
  addArgumentPlaceholder: string;
  citedRefsPlaceholder: string;
  addArgumentSubmit: string;
  evaluateButton: string;
  criteriaTitle: string;
  criteriaLabels: {
    sourceExists: string;
    sourceAccurate: string;
    relevantToCase: string;
    authorPositionAccurate: string;
    conclusionFollowsFromSource: string;
    usesUnverifiedAssumption: string;
    hasContradictingSource: string;
  };
  yes: string;
  no: string;
  uncertain: string;
  aiNotesTitle: string;
  noAiNotes: string;
  missingFactsTitle: string;
  pendingVerificationTitle: string;
  unresolvedTitle: string;
  nextStepTitle: string;
  reportTitle: string;
  generateReport: string;
  reportModeratorOnly: string;
  noReportYet: string;
  reportSections: {
    issue: string;
    positions: string;
    sources: string;
    statuses: string;
    confirmedFacts: string;
    disputedOpinions: string;
    evaluations: string;
    unresolved: string;
    outcome: string;
    nextSteps: string;
  };
  practicalDistinctions: {
    title: string;
    establishedObligation: string;
    requiredWithBracha: string;
    requiredWithoutBracha: string;
    stringencyMeasure: string;
    exempt: string;
    unresolved: string;
  };
}

const STRINGS: Record<TorahAiLang, ChavrutaResearchStrings> = {
  ka: {
    title: 'საერთო კვლევის დაფა',
    toggleLabel: 'კვლევის დაფა',
    close: 'დახურვა',
    reset: 'გასუფთავება',
    roleLabel: 'AI-ის როლი',
    roleModeratorOnly: 'როლს ცვლის მხოლოდ მასპინძელი ან თანამასპინძელი',
    roles: {
      teacher: 'მასწავლებელი',
      moderator: 'მოდერატორი',
      researcher: 'მკვლევარი',
    },
    roleHints: {
      teacher: 'ხსნის ტექსტს და ტერმინებს, სვამს გასაგებ კითხვებს.',
      moderator: 'ნეიტრალურად მართავს დიალოგს და იცავს თანაბარ კრიტერიუმებს.',
      researcher: 'იძიებს პირველწყაროებს და ამოწმებს მტკიცებულებების სტატუსს.',
    },
    statuses: {
      idle: 'მზადაა',
      planning: 'იგეგმება კვლევა…',
      retrieving: 'იძებნება წყაროები…',
      analyzing: 'მიმდინარეობს ანალიზი…',
      validating: 'მოწმდება ციტატები…',
      ready: 'დასრულებულია',
      error: 'შეცდომა',
    },
    archetypes: {
      simple_fact: 'მარტივი ფაქტი',
      source_verification: 'წყაროს გადამოწმება',
      practical_halacha: 'პრაქტიკული ჰალახა',
      comparative: 'აზრთა შედარება',
      deep_sugya: 'ღრმა სუგია',
      textual_study: 'ტექსტის სწავლა',
    },
    depths: {
      concise: 'მოკლე',
      layered: 'ფენობრივი',
      full_research: 'სრული კვლევა',
    },
    evidenceBadges: {
      VERIFIED_PRIMARY: 'დადასტურებული პირველწყარო',
      VERIFIED_SECONDARY: 'დადასტურებული განმარტება',
      VERIFIED_EDITORIAL_SUMMARY: 'გადამოწმებული შეჯამება',
      UNVERIFIED_REFERENCE: 'გადაუმოწმებელი მითითება',
      ANALOGY_ONLY: 'მხოლოდ ანალოგია',
      UNSUPPORTED: 'დაუდასტურებელი',
    },
    argumentStatuses: {
      supported: 'დადასტურებულია',
      partially_supported: 'ნაწილობრივ დადასტურებულია',
      unsupported: 'დაუდასტურებელია',
      contradicted: 'ეწინააღმდეგება წყაროს',
      requires_verification: 'საჭიროებს გადამოწმებას',
    },
    askSectionTitle: 'კვლევითი კითხვა',
    askPlaceholder: 'დასვით ჰალახური ან თალმუდური კითხვა…',
    askSubmit: 'კვლევის გაშვება',
    askRestricted: 'ამჟამად კვლევის გაშვება მხოლოდ მასპინძელს შეუძლია.',
    activeQuestionLabel: 'მიმდინარე კითხვა',
    sourcesTitle: 'წყაროები და გადამოწმების სტატუსი',
    noSources: 'ჯერ არ არის დამატებული გადამოწმებული წყარო.',
    expandText: 'ტექსტის ნახვა',
    collapseText: 'ტექსტის დაკეცვა',
    openSefaria: 'სეფარიაზე გახსნა',
    unverifiedWarning: 'ორიგინალი ტექსტი არ არის გადამოწმებული — არ გამოდგება დამოუკიდებელ პსაკად.',
    opinionsTitle: 'აზრთა შედარება',
    sephardicLabel: 'სეფარდული პოზიცია',
    ashkenaziLabel: 'აშკენაზური პოზიცია',
    argumentsTitle: 'მონაწილეთა არგუმენტები',
    noArguments: 'დაამატეთ თქვენი არგუმენტი — AI შეაფასებს 7 თანაბარი კრიტერიუმით.',
    addArgumentPlaceholder: 'დაწერეთ თქვენი არგუმენტი ან პოზიცია…',
    citedRefsPlaceholder: 'მითითებული წყაროები (მძიმით გამოყოფილი, არასავალდებულო)',
    addArgumentSubmit: 'არგუმენტის დამატება',
    evaluateButton: 'შეფასება',
    criteriaTitle: 'შეფასების 7 კრიტერიუმი',
    criteriaLabels: {
      sourceExists: 'წყარო რეალურად არსებობს',
      sourceAccurate: 'მითითება ზუსტია',
      relevantToCase: 'ეხება კონკრეტულ შემთხვევას',
      authorPositionAccurate: 'ავტორის პოზიცია ზუსტადაა გადმოცემული',
      conclusionFollowsFromSource: 'დასკვნა წყაროდან გამომდინარეობს',
      usesUnverifiedAssumption: 'ეყრდნობა დაუდასტურებელ დაშვებას',
      hasContradictingSource: 'არსებობს საპირისპირო პირველწყარო',
    },
    yes: 'დიახ',
    no: 'არა',
    uncertain: 'გაურკვეველი',
    aiNotesTitle: 'AI კვლევის შენიშვნები',
    noAiNotes: 'AI-ის პასუხი ჯერ არ არის.',
    missingFactsTitle: 'დასაზუსტებელი ფაქტები',
    pendingVerificationTitle: 'გადასამოწმებელი მითითებები',
    unresolvedTitle: 'გადაუწყვეტელი საკითხი',
    nextStepTitle: 'შემდეგი ნაბიჯი',
    reportTitle: 'საბოლოო კვლევის ანგარიში (10 პუნქტი)',
    generateReport: 'ანგარიშის გენერირება',
    reportModeratorOnly: 'ანგარიშს ქმნის მხოლოდ მასპინძელი ან თანამასპინძელი',
    noReportYet: 'საბოლოო ანგარიში ჯერ არ გენერირებულა.',
    reportSections: {
      issue: '1. განხილული საკითხი',
      positions: '2. მონაწილეთა პოზიციები',
      sources: '3. გამოყენებული წყაროები',
      statuses: '4. წყაროების გადამოწმების სტატუსი',
      confirmedFacts: '5. დადასტურებული ფაქტები',
      disputedOpinions: '6. სადავო მოსაზრებები',
      evaluations: '7. არგუმენტების შეფასება',
      unresolved: '8. გადაუწყვეტელი საკითხები',
      outcome: '9. კვლევის შედეგი',
      nextSteps: '10. შემდეგი ნაბიჯები',
    },
    practicalDistinctions: {
      title: 'პრაქტიკული გამიჯვნა',
      establishedObligation: 'დადგენილი ვალდებულება',
      requiredWithBracha: 'სავალდებულოა კურთხევით',
      requiredWithoutBracha: 'სავალდებულოა კურთხევის გარეშე',
      stringencyMeasure: 'სიმკაცრის ზომა',
      exempt: 'თავისუფალია',
      unresolved: 'გადაუწყვეტელია',
    },
  },
  he: {
    title: 'לוח מחקר משותף',
    toggleLabel: 'לוח מחקר',
    close: 'סגירה',
    reset: 'איפוס',
    roleLabel: 'תפקיד AI',
    roleModeratorOnly: 'רק המארח או שותף לניהול משנים תפקיד',
    roles: {
      teacher: 'מורה',
      moderator: 'מנחה',
      researcher: 'חוקר',
    },
    roleHints: {
      teacher: 'מסביר טקסטים ומושגים ושואל שאלות הבנה.',
      moderator: 'מנחה את הדיון בניטרליות עם קריטריונים שווים.',
      researcher: 'מאתר מקורות ראשוניים ומאמת את סטטוס הראיות.',
    },
    statuses: {
      idle: 'מוכן',
      planning: 'מתכנן מחקר…',
      retrieving: 'מאתר מקורות…',
      analyzing: 'מנתח…',
      validating: 'מאמת ציטוטים…',
      ready: 'מוכן',
      error: 'שגיאה',
    },
    archetypes: {
      simple_fact: 'עובדה פשוטה',
      source_verification: 'אימות מקור',
      practical_halacha: 'הלכה למעשה',
      comparative: 'השוואת דעות',
      deep_sugya: 'סוגיה עמוקה',
      textual_study: 'לימוד טקסט',
    },
    depths: {
      concise: 'תמציתי',
      layered: 'רב-שכבתי',
      full_research: 'מחקר מלא',
    },
    evidenceBadges: {
      VERIFIED_PRIMARY: 'מקור ראשוני מאומת',
      VERIFIED_SECONDARY: 'פרשנות מאומתת',
      VERIFIED_EDITORIAL_SUMMARY: 'סיכום ערוך מאומת',
      UNVERIFIED_REFERENCE: 'הפניה לא מאומתת',
      ANALOGY_ONLY: 'אנלוגיה בלבד',
      UNSUPPORTED: 'ללא ביסוס',
    },
    argumentStatuses: {
      supported: 'נתמך',
      partially_supported: 'נתמך חלקית',
      unsupported: 'לא מבוסס',
      contradicted: 'סותר מקור',
      requires_verification: 'דרוש אימות',
    },
    askSectionTitle: 'שאלת מחקר',
    askPlaceholder: 'שאל שאלה הלכתית או תלמודית…',
    askSubmit: 'הרצת מחקר',
    askRestricted: 'כרגע רק המארח יכול להריץ מחקר.',
    activeQuestionLabel: 'שאלה פעילה',
    sourcesTitle: 'מקורות וסטטוס אימות',
    noSources: 'עדיין לא נוספו מקורות מאומתים.',
    expandText: 'הצגת טקסט',
    collapseText: 'הסתרת טקסט',
    openSefaria: 'פתיחה בספריא',
    unverifiedWarning: 'הטקסט המקורי לא אומת — אין להשתמש כהכרעה עצמאית.',
    opinionsTitle: 'השוואת שיטות',
    sephardicLabel: 'עמדה ספרדית',
    ashkenaziLabel: 'עמדה אשכנזית',
    argumentsTitle: 'טיעוני המשתתפים',
    noArguments: 'הוסיפו טיעון — ה-AI יעריך לפי 7 קריטריונים שווים.',
    addArgumentPlaceholder: 'כתבו את הטיעון או העמדה שלכם…',
    citedRefsPlaceholder: 'מקורות מצוטטים (מופרדים בפסיק, רשות)',
    addArgumentSubmit: 'הוספת טיעון',
    evaluateButton: 'הערכה',
    criteriaTitle: '7 קריטריונים להערכה',
    criteriaLabels: {
      sourceExists: 'המקור קיים',
      sourceAccurate: 'ההפניה מדויקת',
      relevantToCase: 'רלוונטי למקרה',
      authorPositionAccurate: 'עמדת המחבר מדויקת',
      conclusionFollowsFromSource: 'המסקנה נובעת מהמקור',
      usesUnverifiedAssumption: 'כולל הנחה לא מאומתת',
      hasContradictingSource: 'קיים מקור ראשוני סותר',
    },
    yes: 'כן',
    no: 'לא',
    uncertain: 'לא ברור',
    aiNotesTitle: 'הערות מחקר AI',
    noAiNotes: 'עדיין אין תשובת AI.',
    missingFactsTitle: 'עובדות חסרות',
    pendingVerificationTitle: 'הפניות הממתינות לאימות',
    unresolvedTitle: 'נושא פתוח',
    nextStepTitle: 'הצעד הבא',
    reportTitle: 'דוח מחקר מסכם (10 סעיפים)',
    generateReport: 'יצירת דוח',
    reportModeratorOnly: 'רק המארח או שותף לניהול יוצרים דוח',
    noReportYet: 'טרם נוצר דוח מסכם.',
    reportSections: {
      issue: '1. הנושא הנדון',
      positions: '2. עמדות המשתתפים',
      sources: '3. מקורות שנעשה בהם שימוש',
      statuses: '4. סטטוס אימות המקורות',
      confirmedFacts: '5. עובדות מאומתות',
      disputedOpinions: '6. דעות חלוקות',
      evaluations: '7. הערכת הטיעונים',
      unresolved: '8. סוגיות פתוחות',
      outcome: '9. תוצאת המחקר',
      nextSteps: '10. צעדים הבאים',
    },
    practicalDistinctions: {
      title: 'הבחנה מעשית',
      establishedObligation: 'חובה מבוססת',
      requiredWithBracha: 'חייב בברכה',
      requiredWithoutBracha: 'חייב ללא ברכה',
      stringencyMeasure: 'מידת חומרא',
      exempt: 'פטור',
      unresolved: 'טרם הוכרע',
    },
  },
  en: {
    title: 'Shared Research Board',
    toggleLabel: 'Research Board',
    close: 'Close',
    reset: 'Reset',
    roleLabel: 'AI Role',
    roleModeratorOnly: 'Only host or co-host can switch AI role',
    roles: {
      teacher: 'Teacher',
      moderator: 'Moderator',
      researcher: 'Researcher',
    },
    roleHints: {
      teacher: 'Explains texts and concepts clearly and asks comprehension questions.',
      moderator: 'Guides discussion neutrally using equal evidence criteria.',
      researcher: 'Retrieves primary sources and tracks verification status.',
    },
    statuses: {
      idle: 'Ready',
      planning: 'Planning research…',
      retrieving: 'Retrieving sources…',
      analyzing: 'Analyzing…',
      validating: 'Validating citations…',
      ready: 'Completed',
      error: 'Error',
    },
    archetypes: {
      simple_fact: 'Simple Fact',
      source_verification: 'Source Verification',
      practical_halacha: 'Practical Halacha',
      comparative: 'Comparative',
      deep_sugya: 'Deep Sugya',
      textual_study: 'Textual Study',
    },
    depths: {
      concise: 'Concise',
      layered: 'Layered',
      full_research: 'Full Research',
    },
    evidenceBadges: {
      VERIFIED_PRIMARY: 'Verified Primary',
      VERIFIED_SECONDARY: 'Verified Secondary',
      VERIFIED_EDITORIAL_SUMMARY: 'Verified Summary',
      UNVERIFIED_REFERENCE: 'Unverified Reference',
      ANALOGY_ONLY: 'Analogy Only',
      UNSUPPORTED: 'Unsupported',
    },
    argumentStatuses: {
      supported: 'Supported',
      partially_supported: 'Partially Supported',
      unsupported: 'Unsupported',
      contradicted: 'Contradicted',
      requires_verification: 'Requires Verification',
    },
    askSectionTitle: 'Research Question',
    askPlaceholder: 'Ask a halachic or Talmudic question…',
    askSubmit: 'Run Research',
    askRestricted: 'Only the host or co-host can run research right now.',
    activeQuestionLabel: 'Active Question',
    sourcesTitle: 'Sources & Verification Status',
    noSources: 'No verified sources added yet.',
    expandText: 'Show text',
    collapseText: 'Hide text',
    openSefaria: 'Open on Sefaria',
    unverifiedWarning: 'Original text unavailable — cannot serve as an independent ruling.',
    opinionsTitle: 'Opinion Comparison',
    sephardicLabel: 'Sephardic Position',
    ashkenaziLabel: 'Ashkenazi Position',
    argumentsTitle: 'Participant Arguments',
    noArguments: 'Add your argument — the AI evaluates everyone using the same 7 criteria.',
    addArgumentPlaceholder: 'Write your argument or position…',
    citedRefsPlaceholder: 'Cited sources (comma-separated, optional)',
    addArgumentSubmit: 'Add Argument',
    evaluateButton: 'Evaluate',
    criteriaTitle: '7 Evaluation Criteria',
    criteriaLabels: {
      sourceExists: 'Source exists',
      sourceAccurate: 'Citation is accurate',
      relevantToCase: 'Relevant to this case',
      authorPositionAccurate: 'Author position accurate',
      conclusionFollowsFromSource: 'Conclusion follows source',
      usesUnverifiedAssumption: 'Uses unverified assumption',
      hasContradictingSource: 'Contradicting primary source',
    },
    yes: 'Yes',
    no: 'No',
    uncertain: 'Uncertain',
    aiNotesTitle: 'AI Research Notes',
    noAiNotes: 'No AI response yet.',
    missingFactsTitle: 'Missing Facts',
    pendingVerificationTitle: 'Pending Verifications',
    unresolvedTitle: 'Unresolved Issue',
    nextStepTitle: 'Next Step',
    reportTitle: 'Final Research Report (10 Points)',
    generateReport: 'Generate Report',
    reportModeratorOnly: 'Only host or co-host generates the final report',
    noReportYet: 'Final report has not been generated yet.',
    reportSections: {
      issue: '1. Issue Discussed',
      positions: '2. Participant Positions',
      sources: '3. Sources Used',
      statuses: '4. Source Verification Statuses',
      confirmedFacts: '5. Confirmed Facts',
      disputedOpinions: '6. Disputed Opinions',
      evaluations: '7. Argument Evaluations',
      unresolved: '8. Unresolved Issues',
      outcome: '9. Research Outcome',
      nextSteps: '10. Next Steps',
    },
    practicalDistinctions: {
      title: 'Practical Distinctions',
      establishedObligation: 'Established Obligation',
      requiredWithBracha: 'Required with Bracha',
      requiredWithoutBracha: 'Required without Bracha',
      stringencyMeasure: 'Stringency Measure',
      exempt: 'Exempt',
      unresolved: 'Unresolved',
    },
  },
};

export function getChavrutaResearchStrings(lang: TorahAiLang): ChavrutaResearchStrings {
  return STRINGS[lang] ?? STRINGS.ka;
}
