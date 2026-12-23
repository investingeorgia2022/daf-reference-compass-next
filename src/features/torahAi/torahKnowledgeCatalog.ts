import type { TorahKnowledgeNode } from './torahAiTypes';

/**
 * Verified canonical Torah Knowledge Navigation taxonomy.
 * Every node carries ONLY real canonical Sefaria reference strings (never fabricated quotes).
 * Selecting a node queries the existing live `/api/torah/sources` retrieval endpoint.
 */
export const TORAH_KNOWLEDGE_CATALOG: TorahKnowledgeNode[] = [
  // --- TOPICS ---
  {
    id: 'topic-shabbat',
    category: 'topics',
    scope: 'halacha',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 253',
    query: 'Shulchan Arukh Orach Chayim 253 reheating shehiyah chazarah',
    labels: { ka: 'შაბათის ჰალახები', he: 'הלכות שבת', en: 'Laws of Shabbat' },
    description: {
      ka: 'შეჰია, ხაზარა და კერძის გაცხელება შაბათს',
      he: 'דיני שהייה, חזרה והטמנה בשבת',
      en: 'Shehiyah, chazarah, and reheating food on Shabbat',
    },
    relatedIds: ['tractate-shabbat-36b', 'halacha-oc-253', 'commentary-rema-253', 'primary-rambam-shabbat'],
  },
  {
    id: 'topic-shema',
    category: 'topics',
    scope: 'talmud',
    canonicalRef: 'Berakhot 2a',
    query: 'Berakhot 2a evening Shema time',
    labels: { ka: 'ქრიათ შემა', he: 'קריאת שמע', en: 'Reciting the Shema' },
    description: {
      ka: 'საღამოსა და დილის შემას დროები და მნიშვნელობა',
      he: 'זמני קריאת שמע של ערבית ושחרית',
      en: 'Times and structure of evening and morning Shema',
    },
    localTalmud: { tractateId: 'berakhot', dafId: '2a' },
    relatedIds: ['tractate-berakhot-2a', 'halacha-oc-235', 'book-deut-6'],
  },
  {
    id: 'topic-mezuzah',
    category: 'topics',
    scope: 'halacha',
    canonicalRef: 'Shulchan Arukh, Yoreh Deah 289',
    query: 'Shulchan Arukh Yoreh Deah 289 mezuzah placement',
    labels: { ka: 'მეზუზა', he: 'מזוזה', en: 'Mezuzah' },
    description: {
      ka: 'მეზუზის დამაგრების ადგილი, დახრა და ბრახა',
      he: 'מקום קביעת המזוזה, אלכסון וברכה',
      en: 'Mezuzah placement, slant dispute, and blessing',
    },
    relatedIds: ['book-deut-6', 'primary-rambam-mezuzah', 'halacha-yd-289'],
  },
  {
    id: 'topic-netilat',
    category: 'topics',
    scope: 'halacha',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 158',
    query: 'Shulchan Arukh Orach Chayim 158 netilat yadayim bread',
    labels: { ka: 'ნეტილათ იადაიმ', he: 'נטילת ידיים', en: 'Washing Hands' },
    description: {
      ka: 'ხელების განბანვა პურის ჭამის წინ',
      he: 'דיני נטילת ידיים לסעודה',
      en: 'Laws of washing hands before a meal with bread',
    },
    relatedIds: ['halacha-oc-158', 'commentary-mb-158'],
  },
  {
    id: 'topic-kiddush',
    category: 'topics',
    scope: 'halacha',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 271',
    query: 'Shulchan Arukh Orach Chayim 271 Shabbat kiddush wine',
    labels: { ka: 'კიდუში', he: 'קידוש', en: 'Kiddush' },
    description: {
      ka: 'შაბათის კიდუშის კანონები და ლოცვის წესი',
      he: 'דיני קידוש על היין בליל שבת',
      en: 'Laws of sanctifying Shabbat over wine',
    },
    relatedIds: ['book-exodus-20', 'topic-shabbat'],
  },

  // --- BOOKS & CHAPTERS ---
  {
    id: 'book-genesis-1',
    category: 'books',
    scope: 'torah',
    canonicalRef: 'Genesis 1:1',
    query: 'Genesis 1:1 creation Rashi',
    labels: { ka: 'ბერეშითი 1', he: 'בראשית א׳', en: 'Genesis 1' },
    description: {
      ka: 'სამყაროს შექმნა და პირველი დღეები',
      he: 'מעשה בראשית',
      en: 'Account of creation and opening Rashi commentary',
    },
    relatedIds: ['commentary-rashi-gen1'],
  },
  {
    id: 'book-exodus-20',
    category: 'books',
    scope: 'torah',
    canonicalRef: 'Exodus 20:8',
    query: 'Exodus 20:8 remember Shabbat day',
    labels: { ka: 'შემოთი 20', he: 'שמות כ׳', en: 'Exodus 20' },
    description: {
      ka: 'ათი მცნება და შაბათის მოხსენიება',
      he: 'עשרת הדברות — זכור את יום השבת',
      en: 'Ten Commandments — remembering the Shabbat day',
    },
    relatedIds: ['topic-kiddush', 'topic-shabbat'],
  },
  {
    id: 'book-deut-6',
    category: 'books',
    scope: 'torah',
    canonicalRef: 'Deuteronomy 6:4',
    query: 'Deuteronomy 6:4 Shema mezuzah',
    labels: { ka: 'დვარიმი 6', he: 'דברים ו׳', en: 'Deuteronomy 6' },
    description: {
      ka: 'შემა ისრაელი და მეზუზის მცნება',
      he: 'פרשת שמע ישראל וציווי מזוזה',
      en: 'Parashat Shema Yisrael and the command of mezuzah',
    },
    relatedIds: ['topic-shema', 'topic-mezuzah'],
  },

  // --- TRACTATES & DAPIM ---
  {
    id: 'tractate-berakhot-2a',
    category: 'tractates',
    scope: 'talmud',
    canonicalRef: 'Berakhot 2a',
    query: 'Berakhot 2a',
    labels: { ka: 'ბერახოთი 2ა', he: 'ברכות ב׳ ע״א', en: 'Berakhot 2a' },
    description: {
      ka: 'როდის იკითხება საღამოს შემა',
      he: 'מאימתי קורין את שמע בערבית',
      en: 'Opening sugya: when do we recite evening Shema?',
    },
    localTalmud: { tractateId: 'berakhot', dafId: '2a' },
    relatedIds: ['topic-shema', 'halacha-oc-235'],
  },
  {
    id: 'tractate-shabbat-36b',
    category: 'tractates',
    scope: 'talmud',
    canonicalRef: 'Shabbat 36b',
    query: 'Shabbat 36b kirah stove',
    labels: { ka: 'შაბათი 36ბ', he: 'שבת ל״ו ע״ב', en: 'Shabbat 36b' },
    description: {
      ka: 'ღუმელზე კერძის დატოვების თალმუდური საფუძველი',
      he: 'כירה שהסיקוה בגפת ובעצים — יסוד דיני שהייה',
      en: 'Talmudic foundation of leaving pots on a stove for Shabbat',
    },
    localTalmud: { tractateId: 'shabbat', dafId: '36b' },
    relatedIds: ['topic-shabbat', 'halacha-oc-253'],
  },
  {
    id: 'tractate-bava-metzia-2a',
    category: 'tractates',
    scope: 'talmud',
    canonicalRef: 'Bava Metzia 2a',
    query: 'Bava Metzia 2a two holding a tallit',
    labels: { ka: 'ბავა მეცია 2ა', he: 'בבא מציעא ב׳ ע״א', en: 'Bava Metzia 2a' },
    description: {
      ka: 'შნაიმ ოხაზინ ბეტალით — საკუთრების დავა',
      he: 'שניים אוחזין בטלית — סוגיית תפיסה ושבועה',
      en: 'Two holding a garment — possession and oath',
    },
    localTalmud: { tractateId: 'bava_metzia', dafId: '2a' },
    relatedIds: ['primary-rambam-shabbat'],
  },
  {
    id: 'tractate-taanit-5b',
    category: 'tractates',
    scope: 'talmud',
    canonicalRef: 'Taanit 5b',
    query: 'Taanit 5b Jacob our father',
    labels: { ka: 'თაყანითი 5ბ', he: 'תענית ה׳ ע״ב', en: 'Taanit 5b' },
    description: {
      ka: 'რაბი იოხანანისა და რავ ნახმანის საუბარი',
      he: 'סוגיית רבי יוחנן ורב נחמן — יעקב אבינו',
      en: 'Conversation of R. Nachman and R. Yitzchak on Jacob',
    },
    localTalmud: { tractateId: 'taanit', dafId: '5b' },
    relatedIds: ['topic-shema'],
  },

  // --- HALACHIC SUBJECTS ---
  {
    id: 'halacha-oc-235',
    category: 'halacha',
    scope: 'halacha',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 235:1',
    query: 'Shulchan Arukh Orach Chayim 235:1 evening Shema',
    labels: { ka: 'ორახ ხაიმი 235:1', he: 'שו״ע או״ח רל״ה:א׳', en: 'Orach Chayim 235:1' },
    description: {
      ka: 'საღამოს შემას დაწყებისა და დასრულების დრო',
      he: 'זמן קריאת שמע של ערבית להלכה',
      en: 'Halachic window for reciting evening Shema',
    },
    relatedIds: ['topic-shema', 'tractate-berakhot-2a'],
  },
  {
    id: 'halacha-oc-253',
    category: 'halacha',
    scope: 'halacha',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 253:1',
    query: 'Shulchan Arukh Orach Chayim 253:1 shehiyah',
    labels: { ka: 'ორახ ხაიმი 253:1', he: 'שו״ע או״ח רנ״ג:א׳', en: 'Orach Chayim 253:1' },
    description: {
      ka: 'შეჰიასა და ხაზარას კანონები (სეფარდული / აშკენაზური)',
      he: 'הלכות שהייה וחזרה (מחבר ורמ״א)',
      en: 'Shehiyah and chazarah rulings (Mechaber & Rema)',
    },
    relatedIds: ['topic-shabbat', 'commentary-rema-253'],
  },
  {
    id: 'halacha-oc-158',
    category: 'halacha',
    scope: 'halacha',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 158:1',
    query: 'Shulchan Arukh Orach Chayim 158:1 netilat yadayim',
    labels: { ka: 'ორახ ხაიმი 158:1', he: 'שו״ע או״ח קנ״ח:א׳', en: 'Orach Chayim 158:1' },
    description: {
      ka: 'პურის ჭამის წინ ხელების განბანვის წესი',
      he: 'חובת נטילת ידיים לפני אכילת פת',
      en: 'Obligation of washing hands before bread',
    },
    relatedIds: ['topic-netilat', 'commentary-mb-158'],
  },
  {
    id: 'halacha-yd-289',
    category: 'halacha',
    scope: 'halacha',
    canonicalRef: 'Shulchan Arukh, Yoreh Deah 289:6',
    query: 'Shulchan Arukh Yoreh Deah 289:6 mezuzah slant',
    labels: { ka: 'იორე დეა 289:6', he: 'שו״ע יו״ד רפ״ט:ו׳', en: 'Yoreh Deah 289:6' },
    description: {
      ka: 'მეზუზის ვერტიკალური თუ დახრილი დამაგრება',
      he: 'קביעת מזוזה זקופה או באלכסון',
      en: 'Vertical vs. slanted mezuzah placement dispute',
    },
    relatedIds: ['topic-mezuzah', 'primary-rambam-mezuzah'],
  },

  // --- PRIMARY SOURCES ---
  {
    id: 'primary-rambam-shabbat',
    category: 'primary',
    scope: 'rishonim',
    canonicalRef: 'Mishneh Torah, Sabbath 3',
    query: 'Mishneh Torah Sabbath 3 shehiyah chazarah',
    labels: { ka: 'რამბამი — შაბათი 3', he: 'רמב״ם הלכות שבת פ״ג', en: 'Rambam, Shabbat 3' },
    description: {
      ka: 'საჭმლის გათბობისა და დატოვების კოდიფიკაცია',
      he: 'דיני שהייה והחזרה במשנה תורה',
      en: 'Codification of shehiyah and chazarah in Mishneh Torah',
    },
    relatedIds: ['topic-shabbat', 'halacha-oc-253'],
  },
  {
    id: 'primary-rambam-mezuzah',
    category: 'primary',
    scope: 'rishonim',
    canonicalRef: 'Mishneh Torah, Tefillin, Mezuzah and the Torah Scroll 5',
    query: 'Mishneh Torah Mezuzah 5 placement',
    labels: { ka: 'რამბამი — მეზუზა 5', he: 'רמב״ם הלכות מזוזה פ״ה', en: 'Rambam, Mezuzah 5' },
    description: {
      ka: 'მეზუზის კანონი და კარის მხარე',
      he: 'הלכות קביעת מזוזה במשנה תורה',
      en: 'Laws of mezuzah placement in Mishneh Torah',
    },
    relatedIds: ['topic-mezuzah', 'halacha-yd-289'],
  },

  // --- COMMENTARIES ---
  {
    id: 'commentary-rashi-gen1',
    category: 'commentaries',
    scope: 'rishonim',
    canonicalRef: 'Rashi on Genesis 1:1',
    query: 'Rashi on Genesis 1:1',
    labels: { ka: 'რაში — ბერეშითი 1:1', he: 'רש״י בראשית א׳:א׳', en: 'Rashi on Genesis 1:1' },
    description: {
      ka: 'რატომ იწყება თორა სამყაროს შექმნით',
      he: 'אמר רבי יצחק לא היה צריך להתחיל את התורה',
      en: 'Why does the Torah begin with Creation?',
    },
    relatedIds: ['book-genesis-1'],
  },
  {
    id: 'commentary-rema-253',
    category: 'commentaries',
    scope: 'acharonim',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 253:2',
    query: 'Rema Shulchan Arukh Orach Chayim 253:2',
    labels: { ka: 'რემას განმარტება 253:2', he: 'רמ״א או״ח רנ״ג:ב׳', en: 'Rema, OC 253:2' },
    description: {
      ka: 'აშკენაზური მიდგომა კერძის გაცხელებაზე',
      he: 'פסיקת הרמ״א בהלכות חזרה והפשרת תבשיל',
      en: 'Ashkenazi gloss on returning and reheating food',
    },
    relatedIds: ['topic-shabbat', 'halacha-oc-253'],
  },
  {
    id: 'commentary-mb-158',
    category: 'commentaries',
    scope: 'acharonim',
    canonicalRef: 'Mishnah Berurah 158:1',
    query: 'Mishnah Berurah 158:1 netilat yadayim',
    labels: { ka: 'მიშნა ბერურა 158:1', he: 'משנה ברורה קנ״ח:א׳', en: 'Mishnah Berurah 158:1' },
    description: {
      ka: 'ხელების განბანვის პრაქტიკული განმარტებები',
      he: 'ביאורים למעשה בדיני נטילת ידיים',
      en: 'Practical commentary on washing hands for bread',
    },
    relatedIds: ['topic-netilat', 'halacha-oc-158'],
  },
];

export function getRelatedKnowledgeNodes(node: TorahKnowledgeNode): TorahKnowledgeNode[] {
  const byId = new Map(TORAH_KNOWLEDGE_CATALOG.map((n) => [n.id, n]));
  return node.relatedIds
    .map((id) => byId.get(id))
    .filter((n): n is TorahKnowledgeNode => Boolean(n));
}

export function findRelatedKnowledgeByRef(canonicalRef: string): TorahKnowledgeNode[] {
  const lower = canonicalRef.toLowerCase();
  return TORAH_KNOWLEDGE_CATALOG.filter(
    (node) =>
      node.canonicalRef.toLowerCase() === lower ||
      lower.includes(node.canonicalRef.toLowerCase().split(':')[0] || '__none__'),
  ).slice(0, 4);
}
