import type { TorahAiLang, TorahTopicScope } from './torahAiTypes';

export interface DailyHalachaTopic {
  lessonKey: string;
  scope: TorahTopicScope;
  /** Whether Sefaria provides an English translation for the primary canonical ref(s). */
  sefariaHasEnglish: boolean;
  canonicalRefs: string[];
  labels: Record<TorahAiLang, string>;
  /** Canonical Sefaria refs/queries only — NO hardcoded fabricated rulings or quotes. */
  prompt: Record<TorahAiLang, string>;
}

/**
 * Verified live against https://www.sefaria.org/api/texts/ on 2026-12-23.
 * Comma + section syntax matches both extractCandidateRefs() and direct Sefaria Texts API lookup.
 */
export const DAILY_HALACHA_TOPICS: DailyHalachaTopic[] = [
  {
    lessonKey: 'shabbat-reheating',
    scope: 'halacha',
    sefariaHasEnglish: true,
    canonicalRefs: ['Shulchan Arukh, Orach Chayim 253:1', 'Mishnah Berurah 253:1'],
    labels: {
      ka: 'შაბათზე საკვების დადგმა და გათბობა (Orach Chayim 253)',
      he: 'שהיה והחזרה בשבת (או״ח רנ״ג)',
      en: 'Shabbat Warming & Returning Food (Orach Chayim 253)',
    },
    prompt: {
      ka: 'მოამზადე ორი გადამოწმებული ჰალახა Shulchan Arukh, Orach Chayim 253:1 და Mishnah Berurah 253:1 წყაროებიდან შაბათზე საჭმლის დადგმისა და გათბობის შესახებ.',
      he: 'הכן שתי הלכות מאומתות מתוך Shulchan Arukh, Orach Chayim 253:1 ו-Mishnah Berurah 253:1 בדיני שהיה והחזרה בשבת.',
      en: 'Prepare two verified Halachot from Shulchan Arukh, Orach Chayim 253:1 and Mishnah Berurah 253:1 regarding keeping and returning food on Shabbat.',
    },
  },
  {
    lessonKey: 'evening-shema',
    scope: 'talmud',
    sefariaHasEnglish: true,
    canonicalRefs: ['Berakhot 2a', 'Shulchan Arukh, Orach Chayim 235:1'],
    labels: {
      ka: 'საღამოს კრიათ შემა (Berakhot 2a)',
      he: 'קריאת שמע של ערבית (ברכות ב׳ א׳)',
      en: 'Evening Shema Timing (Berakhot 2a)',
    },
    prompt: {
      ka: 'მოამზადე ორი გადამოწმებული ჰალახა Berakhot 2a და Shulchan Arukh, Orach Chayim 235:1 წყაროებიდან საღამოს კრიათ შემა-ს დროის შესახებ.',
      he: 'הכן שתי הלכות מאומתות מתוך Berakhot 2a ו-Shulchan Arukh, Orach Chayim 235:1 בדין זמן קריאת שמע של ערבית.',
      en: 'Prepare two verified Halachot from Berakhot 2a and Shulchan Arukh, Orach Chayim 235:1 on the timing of evening Shema.',
    },
  },
  {
    lessonKey: 'mezuzah-placement',
    scope: 'halacha',
    sefariaHasEnglish: true,
    canonicalRefs: ['Shulchan Arukh, Yoreh Deah 289:1'],
    labels: {
      ka: 'მეზუზის დაკიდების წესი (Yoreh Deah 289)',
      he: 'קביעת מזוזה (יו״ד רפ״ט)',
      en: 'Mezuzah Placement (Yoreh Deah 289)',
    },
    prompt: {
      ka: 'მოამზადე ორი გადამოწმებული ჰალახა Shulchan Arukh, Yoreh Deah 289:1 წყაროდან მეზუზის დაკიდების წესზე.',
      he: 'הכן שתי הלכות מאומתות מתוך Shulchan Arukh, Yoreh Deah 289:1 בדיני קביעת מזוזה.',
      en: 'Prepare two verified Halachot from Shulchan Arukh, Yoreh Deah 289:1 on placing a mezuzah.',
    },
  },
  {
    lessonKey: 'netilat-yadayim',
    scope: 'halacha',
    sefariaHasEnglish: true,
    canonicalRefs: ['Shulchan Arukh, Orach Chayim 4:1'],
    labels: {
      ka: 'დილის ხელის დაბანა (Orach Chayim 4)',
      he: 'נטילת ידיים שחרית (או״ח ד׳)',
      en: 'Morning Handwashing (Orach Chayim 4)',
    },
    prompt: {
      ka: 'მოამზადე ორი გადამოწმებული ჰალახა Shulchan Arukh, Orach Chayim 4:1 წყაროდან დილის ნეტილათ იადაიმზე.',
      he: 'הכן שתי הלכות מאומתות מתוך Shulchan Arukh, Orach Chayim 4:1 בדיני נטילת ידיים שחרית.',
      en: 'Prepare two verified Halachot from Shulchan Arukh, Orach Chayim 4:1 on morning Netilat Yadayim.',
    },
  },
  {
    lessonKey: 'shabbat-kiddush',
    scope: 'halacha',
    sefariaHasEnglish: false,
    canonicalRefs: ['Shulchan Arukh, Orach Chayim 271:1'],
    labels: {
      ka: 'შაბათის კიდუში (Orach Chayim 271)',
      he: 'קידוש ליל שבת (או״ח רע״א)',
      en: 'Shabbat Kiddush (Orach Chayim 271)',
    },
    prompt: {
      ka: 'მოამზადე ორი გადამოწმებული ჰალახა Shulchan Arukh, Orach Chayim 271:1 წყაროდან შაბათის კიდუშზე.',
      he: 'הכן שתי הלכות מאומתות מתוך Shulchan Arukh, Orach Chayim 271:1 בדיני קידוש ליל שבת.',
      en: 'Prepare two verified Halachot from Shulchan Arukh, Orach Chayim 271:1 on Shabbat evening Kiddush.',
    },
  },
];

export const TEACHER_STARTER_PROMPTS: Record<TorahAiLang, string[]> = {
  ka: [
    'მასწავლე Berakhot 2a საღამოს შემა-ს დროზე — დამისვი პირველი კითხვა წყაროს განხილვის შემდეგ.',
    'მასწავლე Shulchan Arukh, Orach Chayim 253:1 შაბათზე საჭმლის დადგმაზე.',
    'მასწავლე Shulchan Arukh, Yoreh Deah 289:1 მეზუზის დაკიდებაზე.',
  ],
  he: [
    'למד איתי ברכות ב׳ א׳ על זמן קריאת שמע של ערבית — שאל אותי שאלה לאחר הצגת המקור.',
    'למד איתי Shulchan Arukh, Orach Chayim 253:1 בדיני שהיה והחזרה בשבת.',
    'למד איתי Shulchan Arukh, Yoreh Deah 289:1 בדיני קביעת מזוזה.',
  ],
  en: [
    'Teach me Berakhot 2a on the time for evening Shema — ask me a question after presenting the source.',
    'Teach me Shulchan Arukh, Orach Chayim 253:1 on Shabbat food warming.',
    'Teach me Shulchan Arukh, Yoreh Deah 289:1 on placing a mezuzah.',
  ],
};
