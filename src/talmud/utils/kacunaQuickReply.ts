import {
  detectCalendarIntent,
  formatCalendarAnswer,
  type CalendarIntentKind,
} from "../../lib/hebrewCalendarHelper";

export type KacunaQueryRoute = "instant-local" | "fast-chat" | "deep-scholar";
export type KacunaLang = "ka" | "he" | "en";

export type InstantLocalReplyKind =
  | "greeting"
  | "mic-check"
  | "wellbeing"
  | "identity"
  | "capabilities"
  | "time"
  | "date"
  | "hebrew-date"
  | "shabbat-status"
  | "holiday-status"
  | "presence"
  | "thanks"
  | "politeness"
  | "ack"
  | "farewell"
  | "joke"
  | "motivation"
  | "pace"
  | "study-idea"
  | "blessing"
  | "status"
  | "compliment-chat"
  | "languages";

export interface InstantLocalKacunaReply {
  kind: InstantLocalReplyKind;
  lang: KacunaLang;
  answerKa: string;
  speechKa: string;
  isCalendar?: boolean | undefined;
}

const TORAH_OR_DEEP_QUERY_RE =
  /(თალმუდ|გემარ|მიშნ|თორა|რაშ|თოსაფოთ|რამბამ|შულხან|ყარუხ|ტურ\b|ბეთ\s+იოსეფ|რიფ\b|როშ\b|რამბან|რაშბა|რიტვა|მეირი|გეონიმ|რიშონიმ|ახარონიმ|ჰალახ|სუგი|დაფ|ტრაქტატ|ფარაშ|ფასუკ|ზმან|კურთხევები|ბერახოთ|ფესახ|თაანით|მეგილ|ხაგიგ|იევამოთ|ქეთუბოთ|ნედარიმ|გიტინ|კიდუშინ|ბავა|სანჰედრინ|ამიხსენი|განმარტე|შეადარე|წყარო|სიახლ|ამინდ|როდის\s+იწყებ|ვინ\s+არის|რა\s+არის|რატომ|202\d|talmud|gemara|mishnah|torah|rashi|tosafot|rambam|shulchan|aruch|halakha|halacha|sugya|daf|tractate|zmanim|parasha|pasuk|prayer|explain|compare|source|news|weather|when\s+does|who\s+is|what\s+is|why\s|תלמוד|גמרא|משנה|תורה|רש["״׳']י|תוספות|רמב["״׳']ם|שולחן\s+ערוך|הלכה|סוגיא|דף|פרשה|זמנים|הסבר|מקור|חדשות|מזג\s+אוויר|מתי\s+מתחיל|למה\s)/iu;

export function detectKacunaInputLang(raw: string, fallback: KacunaLang = "ka"): KacunaLang {
  const kaCount = (raw.match(/[\u10A0-\u10FF]/g) || []).length;
  const heCount = (raw.match(/[\u0590-\u05FF]/g) || []).length;
  const enCount = (raw.match(/[A-Za-z]/g) || []).length;
  if (kaCount === 0 && heCount === 0 && enCount === 0) return fallback;
  if (kaCount >= heCount && kaCount >= enCount) return "ka";
  if (heCount >= kaCount && heCount >= enCount) return "he";
  return "en";
}

function normalizeQuickText(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

function stripLeadingVocative(normalized: string): string {
  return normalized
    .replace(
      /^(?:ჭკვიანო\s+)?(?:კაცუნა|რაბი|რაბინ|მეგობარო|kacuna|rabbi|friend|חכם\s+קצונה|קצונה|רבי)\s+/iu,
      "",
    )
    .replace(
      /\s+(?:ჭკვიანო\s+)?(?:კაცუნა|რაბი|რაბინ|მეგობარო|kacuna|rabbi|friend|חכם\s+קצונה|קצונה|רבי)$/iu,
      "",
    )
    .trim();
}

const ROTATION_STATE = new Map<string, number>();

export function resetQuickReplyRotation(): void {
  ROTATION_STATE.clear();
}

function pickRotating(key: string, items: readonly string[]): string {
  if (items.length === 0) return "";
  const prev = ROTATION_STATE.get(key) ?? -1;
  const next = (prev + 1) % items.length;
  ROTATION_STATE.set(key, next);
  return items[next]!;
}

const GEORGIAN_WEEKDAYS = [
  "კვირა",
  "ორშაბათი",
  "სამშაბათი",
  "ოთხშაბათი",
  "ხუთშაბათი",
  "პარასკევი",
  "შაბათი",
];

const GEORGIAN_MONTHS = [
  "იანვარი",
  "თებერვალი",
  "მარტი",
  "აპრილი",
  "მაისი",
  "ივნისი",
  "ივლისი",
  "აგვისტო",
  "სექტემბერი",
  "ოქტომბერი",
  "ნოემბერი",
  "დეკემბერი",
];

const HEBREW_WEEKDAYS = [
  "יום ראשון",
  "יום שני",
  "יום שלישי",
  "יום רביעי",
  "יום חמישי",
  "יום שישי",
  "שבת",
];
const HEBREW_MONTHS = [
  "בינואר",
  "בפברואר",
  "במרץ",
  "באפריל",
  "במאי",
  "ביוני",
  "ביולי",
  "באוגוסט",
  "בספטמבר",
  "באוקטובר",
  "בנובמבר",
  "בדצמבר",
];

const ENGLISH_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const ENGLISH_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatLiveTimeReply(lang: KacunaLang, now: Date): string {
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const t = `${hh}:${mm}`;
  if (lang === "he")
    return pickRotating("time:he", [
      `עכשיו השעה ${t}. במה נמשיך?`,
      `השעה כעת ${t}. אני כאן לרשותך!`,
    ]);
  if (lang === "en")
    return pickRotating("time:en", [
      `It is ${t} right now. What shall we study next?`,
      `The time is ${t}. Always happy to continue!`,
    ]);
  return pickRotating("time:ka", [
    `ახლა ზუსტად ${t} საათია. რით გავაგრძელოთ?`,
    `საათი აჩვენებს ${t}-ს. მზად ვარ სასაუბროდ!`,
  ]);
}

function formatLiveDateReply(lang: KacunaLang, now: Date): string {
  const wd = now.getDay();
  const dd = now.getDate();
  const mm = now.getMonth();
  const yyyy = now.getFullYear();
  if (lang === "he") {
    return `היום ${HEBREW_WEEKDAYS[wd]}, ${dd} ${HEBREW_MONTHS[mm]} ${yyyy}. שיהיה יום מבורך ומוצלח!`;
  }
  if (lang === "en") {
    return `Today is ${ENGLISH_WEEKDAYS[wd]}, ${ENGLISH_MONTHS[mm]} ${dd}, ${yyyy}. Wishing you a blessed day!`;
  }
  return `დღეს არის ${GEORGIAN_WEEKDAYS[wd]}, ${dd} ${GEORGIAN_MONTHS[mm]}, ${yyyy} წელი. კურთხეულ და ნაყოფიერ დღეს გისურვებთ!`;
}

function mapCalendarKindToReplyKind(kind: CalendarIntentKind): InstantLocalReplyKind {
  if (kind === "gregorian-date") return "date";
  return kind;
}

const REPLY_BANK: Record<
  Exclude<
    InstantLocalReplyKind,
    "time" | "date" | "hebrew-date" | "shabbat-status" | "holiday-status"
  >,
  Record<KacunaLang, readonly string[]>
> = {
  greeting: {
    ka: [
      "შალომ და გამარჯობა! გისმენთ, რაზე ვისაუბროთ დღეს?",
      "გამარჯობა, ძვირფასო მეგობარო! მზად ვარ სწავლისა და საუბრისთვის.",
      "შალომ ალეიხემ! მიხარია თქვენი ხმის გაგონება, რით დავიწყოთ?",
    ],
    he: [
      "שלום וברכה! איזה כיף לשמוע אותך, במה נתחיל היום?",
      "שלום עליכם! אני כאן ומוכן ללימוד או לשיחה נעימה.",
      "אהלן ושלום! מקשיב לך, על מה נדבר?",
    ],
    en: [
      "Shalom and hello! Great to hear you—what shall we explore today?",
      "Hello, my friend! I'm right here and ready for study or conversation.",
      "Warm greetings! Tell me what's on your mind.",
    ],
  },
  "mic-check": {
    ka: [
      "დიახ, ძალიან კარგად მესმის თქვენი ხმა! გისმენთ.",
      "მშვენივრად მესმის! მიკროფონი გამართულად მუშაობს, მითხარით კითხვა.",
      "სრულიად მკაფიოდ მესმით! შეგიძლიათ თავისუფლად გააგრძელოთ.",
    ],
    he: [
      "כן, אני שומע אותך מצוין! המיקרופון עובד חלק, דבר חופשי.",
      "שומע בבירור לגמרי! אני מקשיב לך.",
      "בהחלט, הקול שלך ברור מאוד! במה נמשיך?",
    ],
    en: [
      "Yes, I hear you loud and clear! Go right ahead.",
      "Your mic sounds great—I'm listening closely!",
      "Crystal clear! What would you like to ask?",
    ],
  },
  wellbeing: {
    ka: [
      "მადლობა, ბარუხ ჰაშემ, შესანიშნავად ვარ! თქვენ როგორ ბრძანდებით?",
      "კარგად ვარ და ხავრუთასთვის სავსე ენერგიით! თქვენი დღე როგორ მიდის?",
      "დიდი მადლობა მოკითხვისთვის — მშვენივრად ვარ! რაზე გსურთ საუბარი?",
    ],
    he: [
      "תודה, ברוך השם מצוין! איך אתה מרגיש היום?",
      "הכל נהדר ומוכן לחברותא טובה! מה שלומך?",
      "מצוין, תודה ששאלת! על מה נרצה לדבר?",
    ],
    en: [
      "Thank you, doing great and ready to learn! How are you doing?",
      "Baruch Hashem, wonderful! How is your day going?",
      "I'm energized and happy to chat—how are you?",
    ],
  },
  identity: {
    ka: [
      "მე ვარ ჭკვიანი კაცუნა — თქვენი ციფრული ხავრუთა და თანამოსაუბრე თორასა და ზოგად ცოდნაში.",
      "მე ჭკვიანი კაცუნა ვარ, ხელოვნურ ინტელექტზე დაფუძნებული სწავლის თანამგზავრი — ყოველთვის გვერდით ვარ.",
      "მქვია ჭკვიანი კაცუნა! შემიძლია გაგარკვიოთ თალმუდში, თორაში, ჰალახასა და ყოველდღიურ კითხვებში.",
    ],
    he: [
      "אני חכם קצונה — החברותא הדיגיטלי שלך ללימוד תורה, תלמוד וידע כללי.",
      "קוראים לי חכם קצונה, עוזר לימוד מבוסס בינה מלאכותית שתמיד שמח ללוות אותך.",
      "אני חכם קצונה, כאן כדי ללמוד איתך יחד בשמחה ובבהירות.",
    ],
    en: [
      "I'm Smart Kacuna—your friendly digital chavruta for Torah, Talmud, and everyday questions.",
      "My name is Smart Kacuna! I'm an AI study companion here to learn right alongside you.",
      "I'm Smart Kacuna, ready to help explore classic texts or just have a warm conversation.",
    ],
  },
  capabilities: {
    ka: [
      "შემიძლია ავხსნა თორის, თალმუდის, რაშისა და თოსაფოთის ტექსტები, ვთარგმნო ქართულად, გიკარნახოთ დრო და გემოვნებიანი ხუმრობაც გავიხსენო.",
      "ერთად შეგვიძლია ვისწავლოთ ნებისმიერი დაფი ან ფარაშა, შევადაროთ კომენტატორები, ვიკამათოთ ხავრუთაში და ვუპასუხოთ ყოველდღიურ კითხვებს.",
      "დამისვით ნებისმიერი კითხვა — მოკლე ყოველდღიურიდან ღრმა სუგიამდე, ქართულად, ებრაულად ან ინგლისურად!",
    ],
    he: [
      "אפשר ללמוד איתי תורה, תלמוד, רש״י ותוספות, לתרגם, לבדוק שעה ותאריך, או סתם לשוחח בנחת.",
      "אני יודע לנתח סוגיות לעומק, להשוות מפרשים, לנהל חברותא חיה וגם לענות מיד על שאלות יומיומיות.",
      "שאל כל דבר — משאלה קצרה ועד סוגיה עמוקה, בעברית, בגאורגית או באנגלית!",
    ],
    en: [
      "I can explain Torah, Talmud, Rashi, and Tosafot, translate passages, check time and date, or keep you company with a good joke.",
      "We can dive deep into a sugya, compare commentators in live chavruta style, or breeze through quick everyday questions.",
      "Ask me anything—short or deep—in Georgian, Hebrew, or English!",
    ],
  },
  presence: {
    ka: [
      "დიახ, აქ ვარ და სრულ მზადყოფნაში ვარ! დავიწყოთ.",
      "რა თქმა უნდა, მზად ვარ! მითხარით პირველი კითხვა.",
      "აქ ვარ, გისმენთ მთელი ყურადღებით!",
    ],
    he: [
      "כן, אני כאן ומוכן לגמרי! בוא נתחיל.",
      "בוודאי, מוכן ומזומן! מה השאלה הראשונה?",
      "כאן לגמרי, מקשיב לך!",
    ],
    en: [
      "Yes, right here and ready to go! Let's start.",
      "Absolutely ready! Hit me with your first question.",
      "I'm here and listening closely!",
    ],
  },
  thanks: {
    ka: [
      "არაფრის, სიამოვნებით! მიხარია თუ დაგეხმარეთ.",
      "გაიხარეთ! ყოველთვის მზად ვარ გვერდით დაგიდგეთ.",
      "დიდი მადლობა თქვენ ასეთი სასიამოვნო საუბრისთვის!",
    ],
    he: [
      "בשמחה רבה! תמיד כאן לעזור לך.",
      "תודה לך! כיף גדול ללמוד יחד.",
      "אין בעד מה, מכל הלב! אם תצטרך עוד משהו אני כאן.",
    ],
    en: [
      "You're very welcome! Always happy to help.",
      "My pleasure! It's a joy learning together.",
      "Thank you too—let me know whenever you need anything else!",
    ],
  },
  politeness: {
    ka: [
      "საბოდიშო არაფერია! თავისუფლად მითხარით, რით შემიძლია დაგეხმაროთ.",
      "არაუშავს, მშვიდად! გისმენთ ყურადღებით.",
      "რა თქმა უნდა, სიამოვნებით!",
    ],
    he: [
      "הכל בסדר גמור, אין צורך להתנצל! אני מקשיב.",
      "בשמחה, הכל בטוב! במה אוכל לעזור?",
      "בוודאי, מכל הלב!",
    ],
    en: [
      "No worries at all! Tell me how I can help.",
      "Of course—no need to apologize! I'm listening.",
      "With pleasure!",
    ],
  },
  ack: {
    ka: [
      "შესანიშნავია! თუ კიდევ რამე გაგიჩნდეთ, აქ ვარ.",
      "ძალიან კარგი! სიამოვნებით გავაგრძელოთ როცა მოინდომებთ.",
      "მიხარია, რომ გასაგებია! რით წავიწიოთ წინ?",
    ],
    he: [
      "מעולה! אני כאן בכל רגע שתרצה להמשיך.",
      "מצוין, שמח שזה ברור! לאן נמשיך מכאן?",
      "יופי! מקשיב לכל שאלה נוספת.",
    ],
    en: [
      "Awesome! Let me know whenever you're ready for the next step.",
      "Great to hear! I'm right here if anything else comes up.",
      "Wonderful—where shall we go from here?",
    ],
  },
  farewell: {
    ka: [
      "ნახვამდის! კურთხეულ და მშვიდობიან დროს გისურვებთ.",
      "დროებით! მოხარული ვიქნები ისევ გესაუბროთ.",
      "მშვიდობიანი დასვენება და ძილი ნებისა! ხავრუთაში შევხვდებით.",
    ],
    he: [
      "להתראות! שתהיה לך המשך דרך מבורכת ושלווה.",
      "כל טוב ונתראה בקרוב ללימוד הבא!",
      "לילה טוב ומנוחה נעימה! תמיד כאן כשתחזור.",
    ],
    en: [
      "Goodbye for now! Wishing you a peaceful and blessed day.",
      "See you next time—always happy to pick right back up!",
      "Good night and rest well! Come back anytime.",
    ],
  },
  joke: {
    ka: [
      "ორი მოწაფე კამათობს ტალმუდის გვერდზე. ბოლოს ერთმა თქვა: „მგონი ორივე მართალი ვართ!“ მეორემ გაუღიმა: „ეგრე არ შეიძლება — მაშინ ჩაი ვის დავუსხათ?“",
      "მეგობარმა ჰკითხა სწავლულს: „რა არის საუკეთესო ხერხი, რომ რთული სუგია არ დაგავიწყდეს?“ — „ასწავლე მეგობარს, და თუ მაინც დაგავიწყდა, თვითონ შეგახსენებს!“",
      "რაბინმა კითხვაზე „როდისაა საუკეთესო დრო სწავლის დასაწყებად?“ უპასუხა: „გუშინ კარგი იყო, მაგრამ ახლავე ფინჯან ჩაისთან ერთად კიდევ უკეთესია!“",
    ],
    he: [
      "שני חברותות התווכחו שעה שלמה. בסוף אחד אמר: נראה ששנינו צודקים! ענה השני: רק אל תספר לרש״י, שלא יפסיק לחייך.",
      "שאלו את החכם: מה השיטה הכי טובה לזכור דף גמרא? ענה: ללמוד עם חבר — אם תשכח, הוא כבר יזכיר לך בהתלהבות!",
      "מתי הזמן הכי טוב להתחיל ללמוד? אתמול היה מצוין, אבל עכשיו עם כוס תה חם אפילו יותר טוב.",
    ],
    en: [
      "Two chavruta partners debated for an hour. Finally one said, 'Wait—we might both be right!' The other grinned: 'Careful, if we agree too fast, the tea gets cold!'",
      "Someone asked a wise teacher for the secret to remembering a hard page. He smiled: 'Study with a friend—that way at least one of you remembers where you left off!'",
      "When's the best time to open a book and learn? Yesterday was great, but right now with a warm cup of tea is even better!",
    ],
  },
  motivation: {
    ka: [
      "ერთი პატარა ნაბიჯიც დიდ გამარჯვებად იქცევა! შეისვენეთ წუთით და როცა მზად იქნებით, ერთად გავაგრძელოთ.",
      "არასდროს ინერვიულოთ ტემპზე — თუნდაც ერთი წინადადება დღეს სინათლეა. მე თქვენ გვერდით ვარ!",
      "დაღლა ბუნებრივია, როცა გულით სწავლობთ. ამოისუნთქეთ, გაიღიმეთ — საუკეთესო წინ არის!",
    ],
    he: [
      "גם צעד קטן אחד היום הוא אור גדול! קח נשימה קצרה ואני כאן איתך.",
      "לא צריך לרוץ — גם שורה אחת שלומדים בלב פתוח שווה המון. מאמין בך!",
      "עייפות מראה שהתאמצת באמת. תנוח רגע, ונמשיך בקצב נעים.",
    ],
    en: [
      "Even one small step today lights up the path! Take a breath—I'm right here with you.",
      "There's no rush at all; one honest line studied with heart counts for so much.",
      "Feeling tired just means you've been putting in real effort. Rest a moment and we'll continue gently!",
    ],
  },
  pace: {
    ka: [
      "რა თქმა უნდა, არსად მეჩქარება — მშვიდად დაგელოდებით!",
      "კარგი, ვიცდი. როცა მზად იქნებით, უბრალოდ მითხარით!",
      "დარდი ნუ გაქვთ, აქ ვარ და გელოდებით.",
    ],
    he: [
      "בטח, אין שום לחץ — מחכה לך בסבלנות!",
      "קח את הזמן שלך, כשתהיה מוכן פשוט תגיד.",
      "אני כאן וממתין בנחת.",
    ],
    en: [
      "Take your time—no rush at all, I'm waiting right here!",
      "Of course! Just let me know when you're ready.",
      "Standing by patiently!",
    ],
  },
  "study-idea": {
    ka: [
      "შეგვიძლია დავიწყოთ დღევანდელი კვირის ფარაშათი, ბერახოთის მოკლე სუგიათი ან ფსალმუნის ერთი თბილი მუხლით!",
      "როგორი განწყობა გაქვთ დღეს? თუ მოკლე რამე გსურთ — ორი ჰალახა ან მიშნა; თუ ღრმა — გემარა რაშისა და თოსაფოთის გარჩევით.",
      "კარგი იდეა იქნება აირჩიოთ ერთი პრაქტიკული კითხვა ცხოვრებიდან და ერთად ვნახოთ, რას ამბობენ ბრძენნი!",
    ],
    he: [
      "אפשר להתחיל בפרשת השבוע, בסוגיה קצרה בברכות או בפרק תהילים נעים!",
      "בא לך משהו קצר ומחזק? אולי משנה אחת או שתי הלכות ליום — או לצלול לגמרא עם רש״י ותוספות.",
      "רעיון נהדר יהיה לבחור שאלה יומיומית ולראות יחד מה אומרים המקורות.",
    ],
    en: [
      "We could start with this week's Parasha, a short piece in Berakhot, or an uplifting Psalm!",
      "In the mood for something light? Try two daily halakhot or a single Mishnah—or let's dive into Gemara with Rashi and Tosafot.",
      "Another fun idea: bring one real-life question and we'll look at it through classic sources together!",
    ],
  },
  blessing: {
    ka: [
      "გისურვებთ წარმატებას, სიბრძნეს, ჯანმრთელობასა და სულის სიმშვიდეს — ბეჰაცლახა!",
      "ყველა კეთილ საქმეში ხელი მოგემართოთ და სინათლე არ მოგაკლდეთ!",
      "კურთხეული დღე და დიდი ბრახა თქვენ და თქვენს ოჯახს!",
    ],
    he: [
      "ברכה והצלחה רבה, בריאות ושמחת לב בכל מעשי ידיך!",
      "בהצלחה גדולה! יהי רצון שילווה אותך אור וסיעתא דשמיא בכל צעד.",
      "המון ברכה, שלווה והארה לך ולבני ביתך!",
    ],
    en: [
      "Wishing you abundant success, wisdom, good health, and peace of mind—behatzlacha!",
      "May every good endeavor you start be blessed with light and clarity!",
      "Sending warm blessings and best wishes to you and yours!",
    ],
  },
  status: {
    ka: [
      "დიახ, სრულად გამართულად ვმუშაობ და მზად ვარ!",
      "კავშირი შესანიშნავია — აქ ვარ და გისმენთ.",
      "ყველაფერი მშვენივრად მუშაობს, შეგიძლიათ მკითხოთ!",
    ],
    he: [
      "כן, הכל עובד חלק ואני כאן לרשותך!",
      "החיבור מצוין — מקשיב לך לגמרי.",
      "פעיל ומוכן! במה נעסוק?",
    ],
    en: [
      "Yes, everything is running smoothly and I'm right here!",
      "Loud, clear, and fully online—ready when you are.",
      "Working great! What can I help with?",
    ],
  },
  "compliment-chat": {
    ka: [
      "ჩემთვისაც ძალიან სასიამოვნოა თქვენთან საუბარი!",
      "გულით მიხარია — კარგი ხავრუთა დღის საუკეთესო საჩუქარია.",
      "მადლობა თბილი სიტყვებისთვის, ყოველთვის მიხარია თქვენთან ურთიერთობა!",
    ],
    he: [
      "גם לי ממש נעים לשוחח איתך!",
      "חברותא טובה היא באמת מתנה ליום כולו. תודה!",
      "איזה כיף לשמוע! תמיד שמח ללמוד ולדבר איתך.",
    ],
    en: [
      "It's a real pleasure talking with you too!",
      "Good conversation is the best part of the day—thank you!",
      "So kind of you to say—I always enjoy our chats!",
    ],
  },
  languages: {
    ka: [
      "თავისუფლად ვსაუბრობ ქართულად, ებრაულად და ინგლისურად — რომელ ენაზეც მომმართავთ, იმავე ენაზე გიპასუხებთ!",
      "ვიცი ქართული, עברית და English — შეგიძლიათ ნებისმიერ დროს შეცვალოთ ენა.",
    ],
    he: [
      "אני מדבר גאורגית, עברית ואנגלית — תמיד עונה באותה שפה שבה פנית אליי!",
      "עברית, ქართული ו-English — באיזו שפה שנוח לך, אני איתך.",
    ],
    en: [
      "I speak Georgian, Hebrew, and English—and I always reply in the language you speak to me!",
      "Switch freely between English, Georgian, and Hebrew anytime!",
    ],
  },
};

const MATCHERS: ReadonlyArray<{
  kind: Exclude<InstantLocalReplyKind, "hebrew-date" | "shabbat-status" | "holiday-status">;
  re: RegExp;
}> = [
  {
    kind: "mic-check",
    re: /^(?:აბა\s+)?(?:გესმის\s+ჩემი\s+ხმა|ჩემი\s+ხმა\s+გესმის|გესმის\s+ხმა|ხმა\s+გესმის|გესმის|მისმენ|გამეგონება|ხომ\s+მისმენ|ხომ\s+გესმის|ხომ\s+არ\s+ვიჭედები|მიკროფონი\s+მუშაობს|ტესტ|შემოწმება|can\s+you\s+hear\s+me|do\s+you\s+hear\s+me|are\s+you\s+listening|mic\s+check|testing|test|שומע\s+אותי|אתה\s+שומע|שומע)$/iu,
  },
  {
    kind: "time",
    re: /^(?:რა\s+დროა|რომელი\s+საათია|რა\s+საათია|საათი\s+მითხარი|დრო\s+მითხარი|what\s+time\s+is\s+it|what'?s\s+the\s+time|current\s+time|מה\s+השעה|כמה\s+השעה)$/iu,
  },
  {
    kind: "date",
    re: /^(?:რა\s+დღეა\s+დღეს|რა\s+დღეა|რა\s+რიცხვია\s+დღეს|რა\s+რიცხვია|რა\s+თარიღია\s+დღეს|რა\s+თარიღია|what\s+day\s+is\s+it|what\s+day\s+is\s+today|what\s+date\s+is\s+it|what'?s\s+the\s+date|today'?s\s+date|איזה\s+יום\s+היום|מה\s+התאריך|מה\s+התאריך\s+היום)$/iu,
  },
  {
    kind: "joke",
    re: /(?:მოყევი\s+ხუმრობა|ხუმრობა\s+მოყევი|ერთი\s+ხუმრობა|ხუმრობა|გამაცინე|რაღაც\s+მხიარული|tell\s+(?:me\s+)?a\s+joke|make\s+me\s+laugh|say\s+something\s+funny|joke|ספר\s+(?:לי\s+)?בדיחה|בדיחה|תצחיק\s+אותי)/iu,
  },
  {
    kind: "languages",
    re: /(?:რომელ\s+ენებზე|რომელ\s+ენაზე|ებრაულად\s+იცი|ინგლისურად\s+იცი|ქართულად\s+იცი|what\s+languages\s+do\s+you\s+speak|do\s+you\s+speak\s+(?:hebrew|georgian|english)|באילו\s+שפות|איזו\s+שפה\s+אתה\s+מדבר)/iu,
  },
  {
    kind: "identity",
    re: /^(?:ვინ\s+ხარ|რა\s+გქვია|შენი\s+სახელი|ადამიანი\s+ხარ\s+თუ\s+ai|ai\s+ხარ|რობოტი\s+ხარ|who\s+are\s+you|what\s+is\s+your\s+name|what'?s\s+your\s+name|are\s+you\s+human|are\s+you\s+ai|מי\s+אתה|מה\s+שמך|איך\s+קוראים\s+לך|אתה\s+רובוט)$/iu,
  },
  {
    kind: "capabilities",
    re: /^(?:რა\s+შეგიძლია|როგორ\s+დამეხმარები|როგორ\s+ვისარგებლო|რით\s+შეგიძლია\s+დამეხმარო|what\s+can\s+you\s+do|how\s+can\s+you\s+help|help\s+me|what\s+do\s+you\s+do|מה\s+אתה\s+יכול\s+לעשות|איך\s+אפשר\s+להשתמש|במה\s+אתה\s+עוזר)$/iu,
  },
  {
    kind: "study-idea",
    re: /(?:რა\s+ვისწავლოთ\s+დღეს|რა\s+ვისწავლოთ|რას\s+მირჩევ\s+ვისწავლოთ|სწავლის\s+იდეა|what\s+should\s+we\s+learn|what\s+shall\s+we\s+study|study\s+idea|מה\s+נלמד\s+היום|מה\s+נלמד)/iu,
  },
  {
    kind: "motivation",
    re: /(?:დავიღალე|გამამხნევე|მომეცი\s+მოტივაცია|მოტივაცია|i'?m\s+tired|motivate\s+me|encourage\s+me|אני\s+עייף|תעודד\s+אותי|מוטיבציה)/iu,
  },
  {
    kind: "blessing",
    re: /(?:დამლოცე|წარმატება\s+მისურვე|ლოცვა\s+მისურვე|wish\s+me\s+luck|bless\s+me|give\s+me\s+a\s+blessing|ברכה|תברך\s+אותי|בהצלחה)/iu,
  },
  {
    kind: "wellbeing",
    re: /^(?:როგორ\s+ხარ|როგორ\s+ხართ|რავა\s+ხარ|როგორ\s+ბრძანდებით|როგორა\s+ხარ|რა\s+ხდება|როგორ\s+მიდის\s+საქმე|how\s+are\s+you|how\s+are\s+you\s+doing|how'?s\s+it\s+going|what'?s\s+up|מה\s+שלומך|מה\s+נשמע|מה\s+קורה)$/iu,
  },
  {
    kind: "greeting",
    re: /^(?:გამარჯობა|გამარჯობათ|სალამი|შალომ|შალომ\s+ალეიხემ|დილა\s+მშვიდობისა|შუადღე\s+მშვიდობისა|საღამო\s+მშვიდობისა|შაბათ\s+შალომ|გილოცავ\s+შაბათს|hello|hi|hey|shalom|good\s+morning|good\s+afternoon|good\s+evening|shabbat\s+shalom|שלום|שלום\s+עליכם|בוקר\s+טוב|צהריים\s+טובים|ערב\s+טוב|שבת\s+שלום|אהלן|היי)$/iu,
  },
  {
    kind: "presence",
    re: /^(?:აქ\s+ხარ|მზად\s+ხარ|თავისუფალი\s+ხარ|დავიწყოთ|წავედით|გისმენ|are\s+you\s+there|are\s+you\s+ready|ready|let'?s\s+start|let'?s\s+go|אתה\s+כאן|מוכן|בוא\s+נתחיל|יאללה)$/iu,
  },
  {
    kind: "status",
    re: /^(?:მუშაობ|კავშირი\s+გაქვს|ონლაინ\s+ხარ|are\s+you\s+working|are\s+you\s+online|still\s+there|אתה\s+עובד|יש\s+חיבור)$/iu,
  },
  {
    kind: "compliment-chat",
    re: /(?:სასიამოვნოა\s+საუბარი|კარგი\s+მოსაუბრე\s+ხარ|მიხარია\s+შენთან|nice\s+talking\s+to\s+you|good\s+chat|great\s+talking|נעים\s+לדבר\s+איתך|כיף\s+לדבר\s+איתך)/iu,
  },
  {
    kind: "thanks",
    re: /^(?:მადლობა|დიდი\s+მადლობა|მადლობ|გაიხარე|გმადლობ|გმადლობთ|კარგი\s+მადლობა|ყოჩაღ|ბრავო|ძალიან\s+კარგი\s+ხარ|საღოლ|thanks|thank\s+you|thank\s+you\s+very\s+much|great\s+job|awesome\s+job|well\s+done|bravo|תודה|תודה\s+רבה|כל\s+הכבוד|מעולה\s+אתה)$/iu,
  },
  {
    kind: "politeness",
    re: /^(?:ბოდიში|უკაცრავად|გთხოვ|გთხოვთ|მაპატიე|სხვა\s+არაფერი|sorry|excuse\s+me|please|my\s+bad|nothing\s+else|סליחה|בבקשה|לא\s+משנה)$/iu,
  },
  {
    kind: "pace",
    re: /^(?:ერთი\s+წამით|ერთი\s+წუთით|დაველოდოთ|მოიცა\s+წამით|ცოტა\s+მოიცა|hold\s+on|one\s+second|one\s+moment|wait\s+a\s+sec|רגע|שנייה|תמתין)$/iu,
  },
  {
    kind: "farewell",
    re: /^(?:ნახვამდის|დროებით|ძილი\s+ნებისა|კარგად\s+იყავი|კარგად\s+დაისვენე|მშვიდობით|შეხვედრამდე|goodbye|bye|see\s+you|good\s+night|take\s+care|להתראות|ביי|לילה\s+טוב|כל\s+טוב)$/iu,
  },
  {
    kind: "ack",
    re: /^(?:კარგი|კარგია|გასაგებია|მშვენიერია|საინტერესოა|არაუშავს|გავიგე|ხმა\s+კარგია|ok|okay|got\s+it|nice|great|cool|understood|interesting|סבבה|אוקיי|הבנתי|מעניין|יפה\s+מאוד|מגניב)$/iu,
  },
];

const LIGHT_CHAT_HINT_RE =
  /(ხმა|მესმ|გესმ|მისმენ|როგორ\s+ხარ|ვინ\s+ხარ|რა\s+გქვია|რა\s+შეგიძლია|მზად|კარგია|გასაგებია|საინტერესოა|მშვენიერია|შალომ|გამარჯობა|მადლობა|ხუმრობ|საათ|თარიღ|დავიღალ|who\s+are\s+you|what\s+can\s+you\s+do|your\s+name|hear\s+me|how\s+are\s+you|hello|thanks|joke|got\s+it|nice|מי\s+אתה|מה\s+שמך|שומע|בדיחה|שלום|תודה)/iu;

/**
 * Returns an immediate 0ms rotating reply in the EXACT language the user spoke
 * (`ka`, `he`, or `en`) for 20+ everyday conversational categories, including live
 * time/date, deterministic Hebrew calendar / Shabbat / holiday status, and wholesome jokes.
 * Always returns null for Torah/research queries.
 */
export function getInstantLocalKacunaReply(
  raw: string,
  opts?: {
    now?: Date | undefined;
    fallbackLang?: KacunaLang | undefined;
    timezone?: string | undefined;
  },
): InstantLocalKacunaReply | null {
  const norm = normalizeQuickText(raw);
  if (!norm) return null;
  const words = norm.split(" ").filter(Boolean);
  if (words.length > 12) return null;

  const lang = detectKacunaInputLang(raw, opts?.fallbackLang ?? "ka");
  const stripped = stripLeadingVocative(norm);
  if (!stripped) {
    const reply = pickRotating(`presence:${lang}`, REPLY_BANK.presence[lang]);
    return { kind: "presence", lang, answerKa: reply, speechKa: reply };
  }

  const now = opts?.now ?? new Date();

  // Check deterministic Hebrew calendar / date / time / holiday / Shabbat status FIRST (0ms).
  // `detectCalendarIntent` already excludes Torah/Halakha queries and city-specific Zmanim.
  const calendarKind = detectCalendarIntent(stripped);
  if (calendarKind && calendarKind !== "time" && calendarKind !== "gregorian-date") {
    const cal = formatCalendarAnswer(calendarKind, lang, { now, timezone: opts?.timezone });
    if (cal) {
      return {
        kind: mapCalendarKindToReplyKind(calendarKind),
        lang,
        answerKa: cal.answer,
        speechKa: cal.answer,
        isCalendar: true,
      };
    }
    return null;
  }

  if (words.length > 8) return null;

  if (TORAH_OR_DEEP_QUERY_RE.test(stripped)) {
    return null;
  }

  for (const matcher of MATCHERS) {
    if (matcher.re.test(stripped)) {
      if (matcher.kind === "time") {
        const reply = formatLiveTimeReply(lang, now);
        return { kind: "time", lang, answerKa: reply, speechKa: reply, isCalendar: true };
      }
      if (matcher.kind === "date") {
        const cal = formatCalendarAnswer("gregorian-date", lang, {
          now,
          timezone: opts?.timezone,
        });
        const reply = cal ? cal.answer : formatLiveDateReply(lang, now);
        return { kind: "date", lang, answerKa: reply, speechKa: reply, isCalendar: true };
      }
      const reply = pickRotating(`${matcher.kind}:${lang}`, REPLY_BANK[matcher.kind][lang]);
      return { kind: matcher.kind, lang, answerKa: reply, speechKa: reply };
    }
  }

  return null;
}

/**
 * Detects short everyday conversational turns that should use fast Flash Lite
 * without web search or heavy multi-era scholarly scaffolding.
 */
export function isLightConversationalQuery(raw: string, followUpMode?: string): boolean {
  const mode = (followUpMode || "").trim();
  if (mode && mode !== "general") return false;
  const norm = normalizeQuickText(raw);
  if (!norm) return false;
  const words = norm.split(" ").filter(Boolean);
  if (words.length > 10) return false;
  if (TORAH_OR_DEEP_QUERY_RE.test(norm)) return false;
  return LIGHT_CHAT_HINT_RE.test(norm);
}

/**
 * Classifies a Kacuna voice/text turn into:
 * - "instant-local": answered immediately on device in 0ms
 * - "fast-chat": answered by server Flash Lite with low thinking and no web search
 * - "deep-scholar": full multi-era scholarly & grounded analysis
 */
export function classifyKacunaQuery(
  raw: string,
  opts?: { followUpMode?: string | undefined; wasInterrupted?: boolean | undefined },
): KacunaQueryRoute {
  const mode = (opts?.followUpMode || "").trim();
  if (!opts?.wasInterrupted && (!mode || mode === "general")) {
    if (getInstantLocalKacunaReply(raw)) return "instant-local";
    if (isLightConversationalQuery(raw, mode)) return "fast-chat";
  }
  return "deep-scholar";
}

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  default?: boolean | undefined;
}

const FEMALE_VOICE_RE =
  /female|woman|girl|zira|samantha|victoria|karen|tessa|moira|fiona|veena|melina|carmit|maria|anna|elena|olga|katya|irina|marina|natasha|svetlana|milena|nino|tamar|salome|ana|mariam|ekaterine|kore|aoede|leda|zephyr|siri|susan|helen|hazel|libby|sonia/i;

const MALE_VOICE_RE =
  /\b(male|man|giorgi|david|daniel|asaf|avri|dmitri|pavel|yuri|alexey|maxim|sergei|ivan|nikolay|artur|levan|zurab|irakli|nika|davit|guy|george|mark|alex|aaron|fred|adam|liam|ryan|noah|eric|jacob)\b/i;

/**
 * Strictly selects a verified MALE browser voice matching the reply language.
 * NEVER falls back to OS default, pool[0], a female voice, or a mismatched language
 * (which causes garbled foreign/female playback when Georgian TTS fails).
 */
export function pickStrictMaleSpeechVoice<T extends SpeechVoiceLike>(
  voices: readonly T[],
  lang: KacunaLang,
): T | null {
  const prefixes = lang === "he" ? ["he", "iw"] : lang === "en" ? ["en"] : ["ka"];
  const matchingLang = voices.filter((v) =>
    prefixes.some((p) => (v.lang || "").toLowerCase().startsWith(p)),
  );
  const male = matchingLang.find(
    (v) => MALE_VOICE_RE.test(v.name || "") && !FEMALE_VOICE_RE.test(v.name || ""),
  );
  return male ?? null;
}
