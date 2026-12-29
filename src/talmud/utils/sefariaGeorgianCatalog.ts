// @ts-nocheck

export interface SefariaCategoryMeta {
  en: string;
  ka: string;
  he: string;
  descriptionKa: string;
  accentHex: string;
}

/**
 * Editorial Sefaria category colors (thin top border accents inspired by Sefaria.org)
 * and natural Georgian translations for every top-level & secondary Sefaria category.
 */
export const SEFARIA_TOP_CATEGORIES: SefariaCategoryMeta[] = [
  {
    en: 'Tanakh',
    ka: 'თანახი',
    he: 'תנ״ך',
    descriptionKa: 'თორა, წინასწარმეტყველნი და წერილნი',
    accentHex: '#1E7E8C',
  },
  {
    en: 'Mishnah',
    ka: 'მიშნა',
    he: 'משנה',
    descriptionKa: 'ზეპირი თორას ექვსი წესრიგი (შისა სიდრეი მიშნა)',
    accentHex: '#4B7B58',
  },
  {
    en: 'Talmud',
    ka: 'თალმუდი',
    he: 'תלמוד',
    descriptionKa: 'ბაბილონისა და იერუსალიმის თალმუდი',
    accentHex: '#B8862D',
  },
  {
    en: 'Midrash',
    ka: 'მიდრაში',
    he: 'מדרש',
    descriptionKa: 'აგადისა და ჰალახის მიდრაშები',
    accentHex: '#5B7A3B',
  },
  {
    en: 'Halakhah',
    ka: 'ჰალახა',
    he: 'הלכה',
    descriptionKa: 'მიშნე თორა, ტური, შულხან ყარუხი და ფოსკიმები',
    accentHex: '#2B4C7E',
  },
  {
    en: 'Kabbalah',
    ka: 'კაბალა',
    he: 'קבלה',
    descriptionKa: 'ზოჰარი, სეფერ იეცირა და მისტიკური სწავლებანი',
    accentHex: '#6D3B6E',
  },
  {
    en: 'Liturgy',
    ka: 'ლიტურგია და ლოცვები',
    he: 'סדר התפילה',
    descriptionKa: 'სიდური, მახზორი, ჰაგადა და ფიუტები',
    accentHex: '#8A3448',
  },
  {
    en: 'Jewish Thought',
    ka: 'ებრაული ფილოსოფია',
    he: 'מחשבת ישראל',
    descriptionKa: 'კუზარი, მორე ნევუხიმი და კლასიკური აზროვნება',
    accentHex: '#4A5D75',
  },
  {
    en: 'Tosefta',
    ka: 'თოსეფთა',
    he: 'תוספתא',
    descriptionKa: 'თანაიმთა დამატებითი სწავლებები მიშნას წესრიგით',
    accentHex: '#3B7A75',
  },
  {
    en: 'Chasidut',
    ka: 'ხასიდუთი',
    he: 'חסידות',
    descriptionKa: 'თანია, ლიკუტეი მოჰარანი, სფათ ემეთი და სხვ.',
    accentHex: '#9A5A28',
  },
  {
    en: 'Musar',
    ka: 'მუსარი (ეთიკა)',
    he: 'מוסר',
    descriptionKa: 'მესილათ იეშარიმი, ხოვოთ ჰალევავოთი, ორხოთ ცადიკიმ',
    accentHex: '#2E6650',
  },
  {
    en: 'Responsa',
    ka: 'რესპონსები (შუ״თ)',
    he: 'שו״ת',
    descriptionKa: 'რაბინული ჰალახური კითხვები და პასუხები',
    accentHex: '#7A4336',
  },
  {
    en: 'Second Temple',
    ka: 'მეორე ტაძრის პერიოდი',
    he: 'בית שני',
    descriptionKa: 'აპოკრიფები, მეგილათ თაყანითი და ისტორიული ტექსტები',
    accentHex: '#6E5A47',
  },
  {
    en: 'Reference',
    ka: 'ლექსიკონები და წყაროები',
    he: 'ספרי עיון',
    descriptionKa: 'ჯასტროუს ლექსიკონი, ენციკლოპედიები და გრამატიკა',
    accentHex: '#4E656B',
  },
];

const CATEGORY_KA_MAP: Record<string, { ka: string; he?: string; accentHex?: string }> = {
  ...Object.fromEntries(
    SEFARIA_TOP_CATEGORIES.map((c) => [c.en, { ka: c.ka, he: c.he, accentHex: c.accentHex }])
  ),
  // Subcategories & link categories
  Torah: { ka: 'თორა (ხუმაში)', he: 'תורה', accentHex: '#1E7E8C' },
  Prophets: { ka: 'ნევიიმ (წინასწარმეტყველნი)', he: 'נביאים', accentHex: '#1E7E8C' },
  'Early Prophets': { ka: 'ადრეული წინასწარმეტყველნი', he: 'נביאים ראשונים', accentHex: '#1E7E8C' },
  'Later Prophets': { ka: 'გვიანდელი წინასწარმეტყველნი', he: 'נביאים אחרונים', accentHex: '#1E7E8C' },
  'The Twelve Prophets': { ka: 'თორმეტი მცირე წინასწარმეტყველი', he: 'תרי עשר', accentHex: '#1E7E8C' },
  Writings: { ka: 'ქეთუვიმ (წერილნი)', he: 'כתובים', accentHex: '#1E7E8C' },
  'Five Megillot': { ka: 'ხუთი მეგილა', he: 'חמש מגילות', accentHex: '#1E7E8C' },
  Targum: { ka: 'თარგუმი', he: 'תרגום', accentHex: '#1E7E8C' },
  Bavli: { ka: 'ბაბილონის თალმუდი (ბავლი)', he: 'תלמוד בבלי', accentHex: '#B8862D' },
  Yerushalmi: { ka: 'იერუსალიმის თალმუდი', he: 'תלמוד ירושלמי', accentHex: '#B8862D' },
  'Minor Tractates': { ka: 'მცირე ტრაქტატები', he: 'מסכתות קטנות', accentHex: '#B8862D' },
  'Seder Zeraim': { ka: 'სედერ ზერაყიმი', he: 'סדר זרעים' },
  'Seder Moed': { ka: 'სედერ მოყედი', he: 'סדר מועד' },
  'Seder Nashim': { ka: 'სედერ ნაშიმი', he: 'סדר נשים' },
  'Seder Nezikin': { ka: 'სედერ ნეზიკინი', he: 'סדר נזיקין' },
  'Seder Kodashim': { ka: 'სედერ კოდაშიმი', he: 'סדר קדשים' },
  'Seder Tahorot': { ka: 'სედერ ტაჰოროთი', he: 'סדר טהרות' },
  'Seder Taharot': { ka: 'სედერ ტაჰაროთი', he: 'סדר טהרות' },
  Aggadah: { ka: 'აგადა', he: 'אגדה' },
  'Midrash Aggadah': { ka: 'აგადის მიდრაში', he: 'מדרש אגדה' },
  'Midrash Halakhah': { ka: 'ჰალახური მიდრაში', he: 'מדרש הלכה' },
  'Halakhah Midrash': { ka: 'ჰალახური მიდრაში', he: 'מדרש הלכה' },
  'Halakha Midrash': { ka: 'ჰალახური მიდრაში', he: 'מדרש הלכה' },
  'Midrash Rabbah': { ka: 'მიდრაშ რაბა', he: 'מדרש רבה' },
  'Midrash Tanchuma': { ka: 'მიდრაშ თანხუმა', he: 'מדרש תנחומא' },
  'Yalkut Shimoni': { ka: 'იალკუტ შიმყონი', he: 'ילקוט שמעוני' },
  'Mishneh Torah': { ka: 'მიშნე თორა (რამბამი)', he: 'משנה תורה' },
  'Shulchan Arukh': { ka: 'შულხან ყარუხი', he: 'שולחן ערוך' },
  'Arbaah Turim': { ka: 'არბაყა ტურიმი', he: 'ארבעה טורים' },
  Tur: { ka: 'ტური', he: 'טור' },
  'Beit Yosef': { ka: 'ბეით იოსეფი', he: 'בית יוסף' },
  'Sefer HaChinukh': { ka: 'სეფერ ჰახინუხი', he: 'ספר החינוך' },
  Commentary: { ka: 'კომენტარები', he: 'מפרשים', accentHex: '#1E4E79' },
  'Quoting Commentary': { ka: 'ციტირებული კომენტარები', he: 'מצטטים', accentHex: '#3B648C' },
  'Modern Commentary': { ka: 'თანამედროვე კომენტარები', he: 'פירוש מודרני' },
  Explanations: { ka: 'განმარტებები', he: 'ביאורים' },
  Rishonim: { ka: 'რიშონიმები', he: 'ראשונים' },
  Acharonim: { ka: 'ახარონიმები', he: 'אחרונים' },
  'Rishonim on Talmud': { ka: 'თალმუდის რიშონიმები', he: 'ראשונים על התלמוד' },
  'Acharonim on Talmud': { ka: 'თალმუდის ახარონიმები', he: 'אחרונים על התלמוד' },
  'Rishonim on Tanakh': { ka: 'თანახის რიშონიმები', he: 'ראשונים על התנ״ך' },
  'Acharonim on Tanakh': { ka: 'თანახის ახარონიმები', he: 'אחרונים על התנ״ך' },
  'Rishonim on Mishnah': { ka: 'მიშნას რიშონიმები', he: 'ראשונים על המשנה' },
  'Acharonim on Mishnah': { ka: 'მიშნას ახარონიმები', he: 'אחרונים על המשנה' },
  'Targum Onkelos': { ka: 'თარგუმ ონკელოსი', he: 'תרגום אונקלוס' },
  'Targum Jonathan': { ka: 'თარგუმ იონათანი', he: 'תרגום יונתן' },
  'Targum Yerushalmi': { ka: 'იერუსალიმის თარგუმი', he: 'תרגום ירושלמי' },
  Siddur: { ka: 'სიდური (ლოცვანი)', he: 'סידור' },
  Machzor: { ka: 'მახზორი (სადღესასწაულო ლოცვანი)', he: 'מחזור' },
  Haggadah: { ka: 'ჰაგადა', he: 'הגדה' },
  Piyyutim: { ka: 'ფიუტები (ლიტურგიული პოეზია)', he: 'פיוטים' },
  Piyyut: { ka: 'ფიუტი', he: 'פיוט' },
  Prayers: { ka: 'ლოცვები', he: 'תפילות' },
  'Birkat HaMazon': { ka: 'ბირქათ ჰამაზონი (ტრაპეზის კურთხევა)', he: 'ברכת המזון' },
  Chabad: { ka: 'ხაბადი', he: 'חב״ד' },
  Breslov: { ka: 'ბრესლევი', he: 'ברסלב' },
  'Early Hasidism': { ka: 'ადრეული ხასიდუთი', he: 'חסידות מוקדמת' },
  Apocrypha: { ka: 'აპოკრიფები', he: 'ספרים חיצוניים' },
  Grammar: { ka: 'გრამატიკა', he: 'דקדוק' },
  Dictionary: { ka: 'ლექსიკონები', he: 'מילונים' },
  Encyclopedia: { ka: 'ენციკლოპედია', he: 'אנציקלופדיה' },
  Guides: { ka: 'გზამკვლევები', he: 'מדריכים' },
  Essays: { ka: 'ესეები', he: 'מאמרים' },
  Stories: { ka: 'თხრობები', he: 'סיפורים' },
  Introductions: { ka: 'შესავალი ნაშრომები', he: 'הקדמות' },
  Other: { ka: 'სხვა წყაროები', he: 'מקורות נוספים' },
  All: { ka: 'ყველა', he: 'הכל' },
};

const BOOK_TITLE_KA_MAP: Record<string, string> = {
  // Tanakh
  Genesis: 'ბერეშითი (დაბადება)',
  Exodus: 'შემოთი (გამოსვლა)',
  Leviticus: 'ვაიკრა (ლევიანნი)',
  Numbers: 'ბამიდბარი (რიცხვნი)',
  Deuteronomy: 'დევარიმი (მეორე რჯული)',
  Joshua: 'იეჰოშუაყ',
  Judges: 'შოფტიმი (მსაჯულნი)',
  'I Samuel': 'შმუელი I',
  'II Samuel': 'შმუელი II',
  'I Kings': 'მელახიმი I',
  'II Kings': 'მელახიმი II',
  Isaiah: 'იეშაყიაჰუ (ესაია)',
  Jeremiah: 'ირმიაჰუ (იერემია)',
  Ezekiel: 'იეხეზკელი (ეზეკიელი)',
  Hosea: 'ჰოშეაყ (ოსია)',
  Joel: 'იოელი',
  Amos: 'ყამოსი',
  Obadiah: 'ყოვადია',
  Jonah: 'იონა',
  Micah: 'მიხა',
  Nahum: 'ნახუმი',
  Habakkuk: 'ხაბაკუკი',
  Zephaniah: 'ცეფანია',
  Haggai: 'ხაგაი',
  Zechariah: 'ზეხარია',
  Malachi: 'მალახი',
  Psalms: 'თეჰილიმი (ფსალმუნნი)',
  Proverbs: 'მიშლეი (იგავნი)',
  Job: 'იოვი',
  'Song of Songs': 'შირ ჰაშირიმი (ქებათა ქება)',
  Ruth: 'რუთი',
  Lamentations: 'ეიხა (გოდება)',
  Ecclesiastes: 'კოჰელეთი (ეკლესიასტე)',
  Esther: 'ესთერი',
  Daniel: 'დანიელი',
  Ezra: 'ყეზრა',
  Nehemiah: 'ნეხემია',
  'I Chronicles': 'დივრეი ჰაიამიმი I (ნეშტთა)',
  'II Chronicles': 'დივრეი ჰაიამიმი II (ნეშტთა)',

  // Talmud & Mishnah tractates
  Berakhot: 'ბერახოთი',
  Shabbat: 'შაბათი',
  Eruvin: 'ყერუვინი',
  Pesachim: 'ფესახიმი',
  Shekalim: 'შეკალიმი',
  Yoma: 'იომა',
  Sukkah: 'სუქა',
  Beitzah: 'ბეიცა',
  'Rosh Hashanah': 'როშ ჰაშანა',
  Taanit: 'თაყანითი',
  Megillah: 'მეგილა',
  'Moed Katan': 'მოყედ კატანი',
  Chagigah: 'ხაგიგა',
  Yevamot: 'იევამოთი',
  Ketubot: 'ქეთუბოთი',
  Nedarim: 'ნედარიმი',
  Nazir: 'ნაზირი',
  Sotah: 'სოტა',
  Gittin: 'გიტინი',
  Kiddushin: 'კიდუშინი',
  'Bava Kamma': 'ბავა კამა',
  'Bava Metzia': 'ბავა მეციყა',
  'Bava Batra': 'ბავა ბათრა',
  Sanhedrin: 'სანჰედრინი',
  Makkot: 'მაქოთი',
  Shevuot: 'შევუყოთი',
  Eduyot: 'ყედუიოთი',
  'Avodah Zarah': 'ყავოდა ზარა',
  Avot: 'ავოთი',
  'Pirkei Avot': 'ფირკეი ავოთი (მამათა სწავლანი)',
  Horayot: 'ჰორაიოთი',
  Zevachim: 'ზევახიმი',
  Menachot: 'მენახოთი',
  Chullin: 'ხულინი',
  Bekhorot: 'ბეხოროთი',
  Arakhin: 'ყარახინი',
  Temurah: 'თემურა',
  Keritot: 'ქერითოთი',
  Meilah: 'მეყილა',
  Tamid: 'თამიდი',
  Middot: 'მიდოთი',
  Kinnim: 'კინიმი',
  Keilim: 'ქელიმი',
  Oholot: 'ოჰოლოთი',
  Negaim: 'ნეგაყიმი',
  Parah: 'ფარა',
  Tahorot: 'ტაჰოროთი',
  Mikvaot: 'მიკვაოთი',
  Niddah: 'ნიდა',
  Makhshirin: 'მახშირინი',
  Zavim: 'ზავიმი',
  TevulYom: 'ტევულ იომი',
  'Tevul Yom': 'ტევულ იომი',
  Yadayim: 'იადაიმი',
  Oktzin: 'ყოკცინი',
  Peah: 'ფეა',
  Demai: 'დემაი',
  Kilayim: 'ქილაიმი',
  Sheviit: 'შევიყითი',
  Terumot: 'თერუმოთი',
  Maasrot: 'მაყასროთი',
  'Maaser Sheni': 'მაყასერ შენი',
  Challah: 'ხალა',
  Orlah: 'ყორლა',
  Bikkurim: 'ბიქურიმი',

  // Minor Tractates
  "Avot D'Rabbi Natan": 'ავოთ დერაბი ნათანი',
  'Avot DeRabbi Natan': 'ავოთ დერაბი ნათანი',
  Soferim: 'სოფერიმი',
  Semachot: 'სემახოთი',
  Kallah: 'ქალა',
  'Kallah Rabbati': 'ქალა რაბათი',
  'Derekh Eretz Rabbah': 'დერეხ ერეც რაბა',
  'Derekh Eretz Zuta': 'დერეხ ერეც ზუტა',
  'Pereq HaShalom': 'ფერეკ ჰაშალომი',
  Gerim: 'გერიმი',
  Kutim: 'ქუთიმი',
  Avadim: 'ყავადიმი',
  'Sefer Torah': 'სეფერ თორა',

  // Midrash
  'Yalkut Shimoni on Torah': 'იალკუტ შიმყონი თორაზე',
  'Yalkut Shimoni on Nach': 'იალკუტ შიმყონი ნახზე',
  'Bereishit Rabbah': 'ბერეშით რაბა',
  'Shemot Rabbah': 'შემოთ რაბა',
  'Vayikra Rabbah': 'ვაიკრა რაბა',
  'Bamidbar Rabbah': 'ბამიდბარ რაბა',
  'Devarim Rabbah': 'დევარიმ რაბა',
  'Shir HaShirim Rabbah': 'შირ ჰაშირიმ რაბა',
  'Rut Rabbah': 'რუთ რაბა',
  'Eichah Rabbah': 'ეიხა რაბა',
  'Kohelet Rabbah': 'კოჰელეთ რაბა',
  'Esther Rabbah': 'ესთერ რაბა',
  'Midrash Tanchuma': 'მიდრაშ თანხუმა',
  'Midrash Tanchuma Buber': 'მიდრაშ თანხუმა (ბუბერი)',
  'Mekhilta d\'Rabbi Yishmael': 'მეხილთა დერაბი იშმაყელი',
  'Mekhilta DeRabbi Shimon Bar Yochai': 'მეხილთა დერაბი შიმყონ ბარ იოხაი',
  Sifra: 'სიფრა',
  'Sifrei Bamidbar': 'სიფრეი ბამიდბარ',
  'Sifrei Devarim': 'სიფრეი დევარიმ',
  'Pirkei DeRabbi Eliezer': 'ფირკეი დერაბი ელიყეზერი',
  'Midrash Tehillim': 'მიდრაშ თეჰილიმი',
  'Midrash Mishlei': 'მიდრაშ მიშლეი',
  'Tanna DeBei Eliyahu Rabbah': 'თანა დებეი ელიაჰუ რაბა',
  'Tanna Debe Eliyahu Rabbah': 'თანა დებეი ელიაჰუ რაბა',
  'Tanna DeBei Eliyahu Zuta': 'თანა დებეი ელიაჰუ ზუტა',
  'Pesikta Rabbati': 'ფსიკთა რაბათი',
  'Pesikta D\'Rav Kahana': 'ფსიკთა დერავ ქაჰანა',
  'Pesikta DeRav Kahana': 'ფსიკთა დერავ ქაჰანა',
  'Sefer HaYashar': 'სეფერ ჰაიაშარი',

  // Halakha & Codes
  'Shulchan Arukh, Orach Chayim': 'შულხან ყარუხი — ორახ ხაიმი',
  'Shulchan Arukh, Orach Chaim': 'შულხან ყარუხი — ორახ ხაიმი',
  'Shulchan Arukh, Yoreh Deah': 'შულხან ყარუხი — იორე დეყა',
  'Shulchan Arukh, Even HaEzer': 'შულხან ყარუხი — ევენ ჰაყეზერი',
  'Shulchan Arukh, Choshen Mishpat': 'შულხან ყარუხი — ხოშენ მიშფატი',
  'Mishnah Berurah': 'მიშნა ბრურა',
  'Kitzur Shulchan Arukh': 'კიცურ შულხან ყარუხი',
  'Arukh HaShulchan': 'ყარუხ ჰაშულხანი',
  'Derekh HaMelekh': 'დერეხ ჰამელეხი',
  'Sefer HaMitzvot': 'სეფერ ჰამიცვოთი (რამბამი)',
  'Sefer HaChinukh': 'სეფერ ჰახინუხი',
  'Chayei Adam': 'ხაიეი ადამი',
  'Chochmat Adam': 'ხოხმათ ადამი',
  'Ben Ish Chai': 'ბენ იშ ხაი',
  'Ben Ish Hai': 'ბენ იშ ხაი',
  'Ben Yehoyada': 'ბენ იეჰოიადაყ',
  'Pele Yoetz': 'ფელე იოყეცი',
  'Chafetz Chaim': 'ხაფეც ხაიმი',
  'Chafetz Haim': 'ხაფეც ხაიმი',
  'Or HaChaim': 'ორ ჰახაიმი',
  'Ohr HaChaim': 'ორ ჰახაიმი',
  'Or HaHaim': 'ორ ჰახაიმი',
  'Shmirat HaLashon': 'შმირათ ჰალაშონი',
  'Shemirat Shabbat KeHilchata': 'შმირათ შაბათ ქეჰილხათა',
  'Peninei Halakhah': 'ფნინეი ჰალახა',
  'Sefer Mitzvot Gadol': 'სეფერ მიცვოთ გადოლი (სმაგი)',
  'Kaf HaChayim': 'ქაფ ჰახაიმი',
  'Kaf HaChaim': 'ქაფ ჰახაიმი',
  'Kaf HaHaim': 'ქაფ ჰახაიმი',
  'Eliyah Rabbah': 'ელია რაბა',
  'Elijah Rabbah': 'ელია რაბა',
  'Magen Avraham': 'მაგენ ავრაჰამი',
  'Taz': 'თაზი (ტურეი ზაჰავი)',
  'Turei Zahav': 'ტურეი ზაჰავი',
  'Shach': 'შახი',
  'Siftei Kohen': 'სიფთეი კოჰენი',
  'Biur Halakha': 'ბიურ ჰალახა',
  'Biur Halacha': 'ბიურ ჰალახა',
  "Sha'ar HaTziyun": 'შაყარ ჰაციონი',
  'Shaar HaTziyun': 'შაყარ ჰაციონი',
  "Ba'er Hetev": 'ბაერ ჰეთევი',
  'Baer Hetev': 'ბაერ ჰეთევი',
  'Shulchan Arukh HaRav': 'შულხან ყარუხი ჰარავი',
  'Levush': 'ლევუში',
  'Beur HaGra': 'ბეურ ჰაგრა',
  'Biur HaGra': 'ბიურ ჰაგრა',
  'Pithei Teshuvah': 'ფითხეი თეშუვა',
  'Igrot Moshe': 'იგროთ მოშე',
  'Yabia Omer': 'იაბიყა ომერი',
  'Yalkut Yosef': 'იალკუტ იოსეფი',
  'Chatam Sofer': 'ხათამ სოფერი',
  'Pri Megadim': 'ფრი მეგადიმი',
  'Mishnah Berurah on Shulchan Arukh, Orach Chayim': 'მიშნა ბრურა — შულხან ყარუხი, ორახ ხაიმი',
  'Eliyah Rabbah on Shulchan Arukh, Orach Chayim': 'ელია რაბა — შულხან ყარუხი, ორახ ხაიმი',
  'Kaf HaChayim on Shulchan Arukh, Orach Chayim': 'ქაფ ჰახაიმი — შულხან ყარუხი, ორახ ხაიმი',
  'Rama': 'რემ״ა',
  'Rema': 'რემ״ა',
  'Rashi': 'რაში',
  'Tosafot': 'თოსაფოთი',
  'Rambam': 'რამბამი',
  'Ramban': 'რამბანი',
  'Rashba': 'რაშბა',
  'Ritva': 'რიტვა',
  'Ran': 'რანი',
  'Rosh': 'როში',
  'Rif': 'რიფი',
  'Meiri': 'მეირი',
  'Maharsha': 'მაჰარშა',
  'Maharal': 'მაჰარალი',

  // Liturgy
  'Siddur Ashkenaz': 'სიდურ აშქენაზი',
  'Siddur Sefard': 'სიდურ სეფარდი',
  'Siddur Edot HaMizrach': 'სიდურ ყედოთ ჰამიზრახი',
  'Pesach Haggadah': 'ფესახის ჰაგადა',
  'Birkat HaMazon': 'ბირქათ ჰამაზონი (ტრაპეზის კურთხევა)',
  'Pirkei Shira': 'ფირკეი შირა',

  // Kabbalah, Chasidut, Musar, Jewish Thought
  Zohar: 'ზოჰარი',
  'Zohar Chadash': 'ზოჰარ ხადაში',
  'Tikkunei Zohar': 'თიქუნეი ზოჰარი',
  'Sefer Yetzirah': 'სეფერ იეცირა',
  'Etz Chaim': 'ყეც ხაიმი',
  'Pardes Rimonim': 'ფარდეს რიმონიმი',
  'Tomer Devorah': 'თომერ დევორა',
  'Shaarei Orah': 'შაყარეი ორა',
  Tanya: 'თანია',
  'Likutei Moharan': 'ლიკუტეი მოჰარანი',
  'Sefat Emet': 'სფათ ემეთი',
  'Noam Elimelech': 'ნოყამ ელიმელეხი',
  'Kedushat Levi': 'კდუშათ ლევი',
  'Mei HaShiloach': 'მეი ჰაშილოახი',
  'Netivot Shalom': 'ნეთივოთ შალომი',
  'Mesillat Yesharim': 'მესილათ იეშარიმი',
  'Orchot Tzadikim': 'ორხოთ ცადიკიმი',
  'Shaarei Teshuvah': 'შაყარეი თეშუვა',
  Kuzari: 'ქუზარი',
  'Guide for the Perplexed': 'მორე ნევუხიმი (გზააბნეულთა მეგზური)',
  'Duties of the Heart': 'ხოვოთ ჰალევავოთი (გულთა მოვალეობანი)',
  'Derekh Hashem': 'დერეხ ჰაშემი (უფლის გზა)',
  'Nefesh HaChaim': 'ნეფეშ ჰახაიმი',
  'Emunot VeDeot': 'ემუნოთ ვედეყოთი',
  'Sefer HaIkkarim': 'სეფერ ჰაყიკარიმი',
  'Netzach Yisrael': 'ნეცახ ისრაელი (მაჰარალი)',
  'Tiferet Yisrael': 'თიფერეთ ისრაელი',
  'Jastrow Dictionary': 'ჯასტროუს ლექსიკონი',
  'Megillat Taanit': 'მეგილათ თაყანითი',
};

const COMMENTATOR_PREFIX_KA: Array<{ prefix: string; ka: string }> = [
  { prefix: 'Rashi on ', ka: 'რაში' },
  { prefix: 'Tosafot on ', ka: 'თოსაფოთი' },
  { prefix: 'Ramban on ', ka: 'რამბანი' },
  { prefix: 'Ibn Ezra on ', ka: 'იბნ ყეზრა' },
  { prefix: 'Rashbam on ', ka: 'რაშბამი' },
  { prefix: 'Sforno on ', ka: 'სფორნო' },
  { prefix: 'Or HaChaim on ', ka: 'ორ ჰახაიმი' },
  { prefix: 'Ohr HaChaim on ', ka: 'ორ ჰახაიმი' },
  { prefix: 'Kli Yakar on ', ka: 'ქლი იაკარი' },
  { prefix: 'Chizkuni on ', ka: 'ხიზკუნი' },
  { prefix: 'Malbim on ', ka: 'მალბიმი' },
  { prefix: 'Abarbanel on ', ka: 'აბარბანელი' },
  { prefix: 'Abravanel on ', ka: 'აბრავანელი' },
  { prefix: 'Baal HaTurim on ', ka: 'ბაყალ ჰატურიმი' },
  { prefix: 'Daat Zkenim on ', ka: 'დაყათ ზკენიმი' },
  { prefix: 'Alshich on ', ka: 'ალშიხი' },
  { prefix: 'Siftei Chakhamim on ', ka: 'სიფთეი ხახამიმი' },
  { prefix: 'Metzudat David on ', ka: 'მეცუდათ დავიდი' },
  { prefix: 'Metzudat Zion on ', ka: 'მეცუდათ ციონი' },
  { prefix: 'Radak on ', ka: 'რადაკი' },
  { prefix: 'Ralbag on ', ka: 'რალბაგი' },
  { prefix: 'Onkelos ', ka: 'თარგუმ ონკელოსი' },
  { prefix: 'Targum Jonathan on ', ka: 'თარგუმ იონათანი' },
  { prefix: 'Targum Jerusalem on ', ka: 'იერუსალიმის თარგუმი' },
  { prefix: 'Bartenura on ', ka: 'ბარტენურა' },
  { prefix: 'Tosafot Yom Tov on ', ka: 'თოსაფოთ იომ ტოვი' },
  { prefix: 'Ikar Tosafot Yom Tov on ', ka: 'ყიკარ თოსაფოთ იომ ტოვი' },
  { prefix: 'Maharsha on ', ka: 'მაჰარშა' },
  { prefix: 'Maharam on ', ka: 'მაჰარამი' },
  { prefix: 'Penei Yehoshua on ', ka: 'ფნეი იეჰოშუაყ' },
  { prefix: 'Rashash on ', ka: 'რაშაში' },
  { prefix: 'Ritva on ', ka: 'რიტვა' },
  { prefix: 'Rashba on ', ka: 'რაშბა' },
  { prefix: 'Ran on ', ka: 'რანი' },
  { prefix: 'Meiri on ', ka: 'მეირი' },
  { prefix: 'Rosh on ', ka: 'როში' },
  { prefix: 'Rif ', ka: 'რიფი' },
  { prefix: 'Ben Yehoyada on ', ka: 'ბენ იეჰოიადაყ' },
  { prefix: 'Ben Ish Hai on ', ka: 'ბენ იშ ხაი' },
  { prefix: 'Ben Ish Chai on ', ka: 'ბენ იშ ხაი' },
  { prefix: 'Steinsaltz on ', ka: 'შტაინზალცი' },
  { prefix: 'William Davidson Talmud, ', ka: 'თალმუდი — ' },
  { prefix: 'Yalkut Shimoni on ', ka: 'იალკუტ შიმყონი' },
  { prefix: 'Jerusalem Talmud ', ka: 'იერუსალიმის თალმუდი' },
  { prefix: 'Tosefta ', ka: 'თოსეფთა' },
  { prefix: 'Mishnah ', ka: 'მიშნა' },
];

const PARASHA_AND_PHRASE_KA_MAP: Record<string, string> = {
  // 54 Parshiyot
  bereishit: 'ბერეშითი',
  bereshit: 'ბერეშითი',
  noach: 'ნოახი',
  'lech lecha': 'ლეხ ლეხა',
  'lech-lecha': 'ლეხ ლეხა',
  vayera: 'ვაიერა',
  'chayei sara': 'ხაიეი სარა',
  'chayei sarah': 'ხაიეი სარა',
  toldot: 'თოლდოთი',
  vayetzei: 'ვაიეცე',
  vayishlach: 'ვაიიშლახი',
  vayeshev: 'ვაიეშევი',
  miketz: 'მიკეცი',
  vayigash: 'ვაიიგაში',
  vayechi: 'ვაიეხი',
  shemot: 'შემოთი',
  vaera: 'ვაერა',
  bo: 'ბო',
  beshalach: 'ბეშალახი',
  yitro: 'ითრო',
  mishpatim: 'მიშფატიმი',
  terumah: 'თერუმა',
  tetzaveh: 'თეცავე',
  'ki tisa': 'ქი თისა',
  vayakhel: 'ვაიაკჰელი',
  pekudei: 'ფეკუდეი',
  vayikra: 'ვაიკრა',
  tzav: 'ცავი',
  shmini: 'შმინი',
  shemini: 'შმინი',
  tazria: 'თაზრიაყ',
  metzora: 'მეცორაყ',
  'achrei mot': 'ახარეი მოთი',
  'acharei mot': 'ახარეი მოთი',
  kedoshim: 'კედოშიმი',
  emor: 'ემორი',
  behar: 'ბეჰარი',
  bechukotai: 'ბეხუკოთაი',
  bamidbar: 'ბამიდბარი',
  nasso: 'ნასო',
  naso: 'ნასო',
  "beha'alotcha": 'ბეჰაყალოთხა',
  behaalotcha: 'ბეჰაყალოთხა',
  "sh'lach": 'შლახი',
  shelach: 'შლახი',
  korach: 'კორახი',
  chukat: 'ხუკათი',
  balak: 'ბალაკი',
  pinchas: 'ფინხასი',
  matot: 'მატოთი',
  masei: 'მასყეი',
  devarim: 'დევარიმი',
  vaetchanan: 'ვაეთხანანი',
  eikev: 'ყეკევი',
  ekev: 'ყეკევი',
  "re'eh": 'რეე',
  reeh: 'რეე',
  shoftim: 'შოფტიმი',
  'ki teitzei': 'ქი თეცე',
  'ki tetzei': 'ქი თეცე',
  'ki tavo': 'ქი თავო',
  nitzavim: 'ნიცავიმი',
  vayeilech: 'ვაიელეხი',
  "ha'azinu": 'ჰააზინუ',
  haazinu: 'ჰააზინუ',
  'vezot haberakhah': 'ვეზოთ ჰაბერახა',
  'vezot haberacha': 'ვეზოთ ჰაბერახა',

  // Frequent liturgical, halakhic, and TOC section words/phrases
  torah: 'თორა',
  readings: 'კითხვები',
  reading: 'კითხვა',
  'torah readings': 'თორის კითხვები',
  'torah reading': 'თორის კითხვა',
  'torah reading for': 'თორის კითხვა —',
  'shabbat mincha': 'შაბათის მინხა',
  shabbat: 'შაბათი',
  shabbos: 'შაბათი',
  mincha: 'მინხა',
  shacharit: 'შახარითი',
  maariv: 'მაყარივი',
  musaf: 'მუსაფი',
  monday: 'ორშაბათი',
  thursday: 'ხუთშაბათი',
  'monday, thursday': 'ორშაბათი და ხუთშაბათი',
  weekday: 'სადაგი დღეები',
  weekdays: 'სადაგი დღეები',
  festivals: 'დღესასწაულები',
  festival: 'დღესასწაული',
  rosh: 'როშ',
  chodesh: 'ხოდეში',
  'rosh chodesh': 'როშ ხოდეში',
  'rosh hashanah': 'როშ ჰაშანა',
  'yom kippur': 'იომ ქიფური',
  pesach: 'ფესახი',
  passover: 'ფესახი',
  sukkot: 'სუქოთი',
  shavuot: 'შავუყოთი',
  chanukah: 'ხანუკა',
  purim: 'ფურიმი',
  introduction: 'შესავალი',
  intro: 'შესავალი',
  preface: 'წინასიტყვაობა',
  foreword: 'წინასიტყვაობა',
  conclusion: 'დასკვნა',
  epilogue: 'ეპილოგი',
  appendix: 'დანართი',
  part: 'ნაწილი',
  section: 'სექცია',
  chapter: 'თავი',
  chapters: 'თავები',
  verse: 'მუხლი',
  siman: 'სიმანი',
  halakhah: 'ჰალახა',
  halakha: 'ჰალახა',
  halakhot: 'ჰალახოთი',
  halachot: 'ჰალახოთი',
  'ben ish hai': 'ბენ იშ ხაი',
  'ben ish chai': 'ბენ იშ ხაი',
  'hai gaon': 'ჰაი გაონი',
  chai: 'ხაი',
  chaim: 'ხაიმი',
  chayim: 'ხაიმი',
  haim: 'ხაიმი',
  hayim: 'ხაიმი',
  hahaim: 'ჰახაიმი',
  hachaim: 'ჰახაიმი',
  hachayim: 'ჰახაიმი',
  'laws of': 'კანონები:',
  laws: 'კანონები',
  blessings: 'კურთხევები',
  blessing: 'კურთხევა',
  prayer: 'ლოცვა',
  prayers: 'ლოცვები',
  morning: 'დილის',
  afternoon: 'შუადღის',
  evening: 'საღამოს',
  night: 'ღამის',
  grace: 'კურთხევა',
  after: 'შემდეგ',
  meals: 'ტრაპეზის',
  'grace after meals': 'ტრაპეზის კურთხევა',
  hallel: 'ჰალელი',
  kaddish: 'კადიში',
  kedushah: 'კდუშა',
  amidah: 'ყამიდა',
  shema: 'შემაყ',
  kiddush: 'კიდუში',
  havdalah: 'ჰავდალა',
  selichot: 'სელიხოთი',
  kinot: 'კინოთი',
  haftarah: 'ჰაფთარა',
  haftarot: 'ჰაფთარები',
  book: 'წიგნი',
  first: 'პირველი',
  second: 'მეორე',
  third: 'მესამე',
  fourth: 'მეოთხე',
  fifth: 'მეხუთე',
  on: '—',
  in: '—',
  of: '',
  the: '',
  and: 'და',
  for: '—',
  with: 'თან',
  commentary: 'კომენტარი',
  text: 'ტექსტი',
  notes: 'შენიშვნები',
  note: 'შენიშვნა',
  volume: 'ტომი',
  gate: 'კარიბჭე',
  treatise: 'ტრაქტატი',
  letter: 'წერილი',
  letters: 'წერილები',
  homily: 'დერაშა',
  homilies: 'დერაშები',
  index: 'სარჩევი',
  tanakh: 'თანახი',
  talmud: 'თალმუდი',
  midrash: 'მიდრაში',
  mishnah: 'მიშნა',
  kabbalah: 'კაბალა',
  siddur: 'სიდური',
  machzor: 'მახზორი',
  haggadah: 'ჰაგადა',
  sefer: 'სეფერ',
  orach: 'ორახ',
  chayim: 'ხაიმი',
  yoreh: 'იორე',
  deah: 'დეყა',
  even: 'ევენ',
  haezer: 'ჰაყეზერი',
  choshen: 'ხოშენ',
  mishpat: 'მიშფატი',
  // Core Sefaria Hebrew title terms respecting פ/פּ=ფ, ט=ტ, ק=კ, ח=ხ, ע=ყ, כ=ხ, כּ=ქ, ת=თ, ה=ჰ, ב=ვ, בּ=ბ
  parashat: 'ფარაშათ',
  parasha: 'ფარაშა',
  parashah: 'ფარაშა',
  ein: 'ყეინ',
  yaakov: 'იაყაკოვ',
  shimon: 'შიმყონ',
  shimoni: 'შიმყონი',
  shaar: 'შაყარ',
  shaarei: 'შაყარეი',
  etz: 'ყეც',
  edot: 'ყედოთ',
  arukh: 'ყარუხ',
  aruch: 'ყარუხ',
  avodah: 'ყავოდა',
  eruvin: 'ყერუვინ',
  arakhin: 'ყარახინ',
  olam: 'ყოლამ',
  ikkarim: 'ყიკარიმ',
  ikar: 'ყიკარ',
  keter: 'ქეთერ',
  kli: 'ქლი',
  kol: 'ქოლ',
  kaf: 'ქაფ',
  kavanot: 'ქავანოთ',
  kavanah: 'ქავანა',
  kallah: 'ქალა',
  kuzari: 'ქუზარი',
  kippur: 'ქიფურ',
  ketubot: 'ქეთუბოთ',
  keritot: 'ქერითოთ',
  makkot: 'მაქოთ',
  sukkah: 'სუქა',
  kitzur: 'კიცურ',
  kodesh: 'კოდეშ',
  piyyut: 'ფიუტ',
  piyyutim: 'ფიუტები',
  pesikta: 'ფსიკთა',
  tov: 'ტოვ',
  meilah: 'მეყილა',
  baal: 'ბაყალ',
  daat: 'დაყათ',
  meam: 'მეყამ',
  loez: 'ლოყეზ',
  shem: 'შემ',
  kav: 'კავ',
  yashar: 'იაშარ',
  tzedek: 'ცედეკ',
  tzadik: 'ცადიკ',
  chesed: 'ხესედ',
  gevurah: 'გევურა',
  tiferet: 'თიფერეთ',
  netzach: 'ნეცახ',
  yesod: 'იესოდ',
  malchut: 'მალხუთ',
  malkhut: 'მალხუთ',
  yehoshua: 'იეჰოშუაყ',
  yeshayahu: 'იეშაყიაჰუ',
  yishmael: 'იშმაყელ',
  ovadiah: 'ყოვადია',
  amos: 'ყამოს',
  ezra: 'ყეზრა',
  akiva: 'ყაკივა',
  eliezer: 'ელიყეზერ',
  elazar: 'ელყაზარ',
  eliyahu: 'ელიაჰუ',
  shmuel: 'შმუელ',
  yitzchak: 'იცხაკ',
  avraham: 'ავრაჰამ',
  moshe: 'მოშე',
  aharon: 'აჰარონ',
  yosef: 'იოსეფ',
  david: 'დავიდ',
  shlomo: 'შლომო',
  yehudah: 'იეჰუდა',
  levi: 'ლევი',
  yisrael: 'ისრაელ',
  perek: 'ფერეკ',
  beit: 'ბეით',
  rav: 'რავ',
  rabbi: 'რაბი',
};

export function containsLatinScript(text: string): boolean {
  return /[A-Za-z]/.test(text || '');
}

export function hasHebrewScript(text: string): boolean {
  return /[\u0590-\u05FF]/.test(text || '');
}

export function hasGeorgianScript(text: string): boolean {
  return /[\u10A0-\u10FF\u1C90-\u1CBF]/.test(text || '');
}

/** Deterministic phonetic transliteration from Latin-script Hebrew/Jewish names into Georgian. */
export function transliterateLatinToGeorgian(input: string): string {
  if (!input) return '';
  let str = input.trim();

  // Convert standalone Roman numerals at word boundaries cleanly
  const romanMap: Record<string, string> = {
    I: '1',
    II: '2',
    III: '3',
    IV: '4',
    V: '5',
    VI: '6',
    VII: '7',
    VIII: '8',
    IX: '9',
    X: '10',
  };
  str = str.replace(/\b(VIII|VII|VI|IV|IX|III|II|I|V|X)\b/g, (m) => romanMap[m] || m);

  // Convert Talmud side letters attached to numbers (e.g. 12a -> 12ა, 12b -> 12ბ)
  str = str.replace(/\b(\d+)a\b/gi, '$1ა').replace(/\b(\d+)b\b/gi, '$1ბ');

  // Transliterate any remaining Latin word token by token
  return str.replace(/[A-Za-z][A-Za-z'’-]*/g, (word) => {
    const clean = word.replace(/['’]/g, '').toLowerCase();
    if (!clean) return '';

    let out = '';
    let i = 0;
    while (i < clean.length) {
      const two = clean.slice(i, i + 2);
      const three = clean.slice(i, i + 3);

      if (three === 'sch') {
        out += 'შ';
        i += 3;
        continue;
      }
      if (three === 'tsh') {
        out += 'ჩ';
        i += 3;
        continue;
      }
      if (two === 'tz' || two === 'ts') {
        out += 'ც';
        i += 2;
        continue;
      }
      if (two === 'ch' || two === 'kh') {
        out += 'ხ';
        i += 2;
        continue;
      }
      if (two === 'sh') {
        out += 'შ';
        i += 2;
        continue;
      }
      if (two === 'th') {
        out += 'თ';
        i += 2;
        continue;
      }
      if (two === 'ph') {
        out += 'ფ';
        i += 2;
        continue;
      }
      if (two === 'zh') {
        out += 'ჟ';
        i += 2;
        continue;
      }
      if (two === 'qu') {
        out += 'კვ';
        i += 2;
        continue;
      }
      if (two === 'ei' || two === 'ey') {
        out += 'ეი';
        i += 2;
        continue;
      }
      if (two === 'ai' || two === 'ay') {
        out += 'აი';
        i += 2;
        continue;
      }
      if (two === 'oi' || two === 'oy') {
        out += 'ოი';
        i += 2;
        continue;
      }
      if (two === 'ou') {
        out += 'ოუ';
        i += 2;
        continue;
      }
      if (two === 'ee') {
        out += 'ი';
        i += 2;
        continue;
      }
      if (two === 'oo') {
        out += 'უ';
        i += 2;
        continue;
      }
      if (two === 'aa') {
        out += 'აა';
        i += 2;
        continue;
      }

      const ch = clean[i];
      const next = clean[i + 1] || '';
      switch (ch) {
        case 'a':
          out += 'ა';
          break;
        case 'b':
          out += 'ბ';
          break;
        case 'c':
          out += next === 'e' || next === 'i' || next === 'y' ? 'ს' : 'კ';
          break;
        case 'd':
          out += 'დ';
          break;
        case 'e':
          out += 'ე';
          break;
        case 'f':
          out += 'ფ';
          break;
        case 'g':
          out += 'გ';
          break;
        case 'h':
          out += 'ჰ';
          break;
        case 'i':
          out += 'ი';
          break;
        case 'j':
          out += 'ჯ';
          break;
        case 'k':
          out += 'კ';
          break;
        case 'l':
          out += 'ლ';
          break;
        case 'm':
          out += 'მ';
          break;
        case 'n':
          out += 'ნ';
          break;
        case 'o':
          out += 'ო';
          break;
        case 'p':
          out += 'ფ';
          break;
        case 'q':
          out += 'კ';
          break;
        case 'r':
          out += 'რ';
          break;
        case 's':
          out += 'ს';
          break;
        case 't':
          out += 'თ';
          break;
        case 'u':
          out += 'უ';
          break;
        case 'v':
        case 'w':
          out += 'ვ';
          break;
        case 'x':
          out += 'ქს';
          break;
        case 'y':
          out += 'ი';
          break;
        case 'z':
          out += 'ზ';
          break;
        default:
          break;
      }
      i += 1;
    }

    return out;
  });
}

function localizePhraseSegmentKa(segment: string): string {
  const trimmed = segment.trim();
  if (!trimmed) return '';
  if (!containsLatinScript(trimmed)) return trimmed;

  if (BOOK_TITLE_KA_MAP[trimmed]) return BOOK_TITLE_KA_MAP[trimmed];
  if (CATEGORY_KA_MAP[trimmed]) return CATEGORY_KA_MAP[trimmed].ka;

  const lower = trimmed.toLowerCase();
  if (PARASHA_AND_PHRASE_KA_MAP[lower]) return PARASHA_AND_PHRASE_KA_MAP[lower];

  // Replace multi-word phrases and known words before falling back to phonetic transliteration
  let working = trimmed.replace(/\s*&\s*/g, ' და ');
  const multiWordKeys = Object.keys(PARASHA_AND_PHRASE_KA_MAP).filter((k) => k.includes(' '));
  multiWordKeys.sort((a, b) => b.length - a.length);
  for (const key of multiWordKeys) {
    const kaVal = PARASHA_AND_PHRASE_KA_MAP[key];
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    working = working.replace(regex, kaVal);
  }

  // Word-by-word map + transliteration fallback
  const tokens = working.split(/(\s+|[:/()[\],]+)/);
  const mappedTokens = tokens.map((tok) => {
    if (!tok || !containsLatinScript(tok)) return tok;
    const bookHit = BOOK_TITLE_KA_MAP[tok];
    if (bookHit) return bookHit;
    const phraseHit = PARASHA_AND_PHRASE_KA_MAP[tok.toLowerCase()];
    if (phraseHit !== undefined) return phraseHit;
    return transliterateLatinToGeorgian(tok);
  });

  return mappedTokens
    .join('')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.:])/g, '$1')
    .replace(/\s*—\s*—\s*/g, ' — ')
    .replace(/^—\s*|\s*—$/g, '')
    .trim();
}

export function localizeCategoryKa(enName: string): string {
  if (!enName) return '';
  const direct = CATEGORY_KA_MAP[enName]?.ka;
  if (direct) return direct;
  return localizeBookTitleKa(enName);
}

export function getCategoryAccentHex(categories: string[] | string | undefined): string {
  const first = Array.isArray(categories) ? categories[0] : categories;
  if (!first) return '#1E4E79';
  return CATEGORY_KA_MAP[first]?.accentHex || '#1E4E79';
}

export function localizeBookTitleKa(enTitle: string): string {
  if (!enTitle) return '';
  const trimmed = enTitle.trim();
  if (!trimmed) return '';
  if (!containsLatinScript(trimmed)) return trimmed;

  if (BOOK_TITLE_KA_MAP[trimmed]) return BOOK_TITLE_KA_MAP[trimmed];
  if (CATEGORY_KA_MAP[trimmed]) return CATEGORY_KA_MAP[trimmed].ka;

  for (const entry of COMMENTATOR_PREFIX_KA) {
    if (trimmed.startsWith(entry.prefix)) {
      const rest = trimmed.slice(entry.prefix.length).trim();
      const restKa = rest ? localizeBookTitleKa(rest) : '';
      if (!restKa) return entry.ka;
      if (entry.prefix === 'Mishnah ' || entry.prefix === 'Tosefta ' || entry.prefix === 'Jerusalem Talmud ') {
        return `${entry.ka} ${restKa}`;
      }
      return `${entry.ka} — ${restKa}`;
    }
  }

  if (trimmed.startsWith('Mishneh Torah, ')) {
    const rest = trimmed.slice('Mishneh Torah, '.length);
    return `მიშნე თორა — ${localizeBookTitleKa(rest)}`;
  }

  if (trimmed.includes(',')) {
    const parts = trimmed
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      const firstKa = localizeBookTitleKa(parts[0]);
      const restKa = parts
        .slice(1)
        .map((part) => localizeBookTitleKa(part))
        .filter(Boolean)
        .join(', ');
      return restKa ? `${firstKa} — ${restKa}` : firstKa;
    }
  }

  return localizePhraseSegmentKa(trimmed);
}

/** Localize a TOC section/node label into Georgian without raw English. */
export function localizeSectionLabelKa(label: string, isTalmud = false): string {
  if (!label) return '';
  const trimmed = label.trim();
  if (!trimmed) return '';
  if (/^\d+$/.test(trimmed)) return trimmed;
  if (isTalmud || /^\d+[ab]$/i.test(trimmed)) {
    return trimmed.replace(/^(\d+)a$/i, '$1ა').replace(/^(\d+)b$/i, '$1ბ');
  }
  return localizeBookTitleKa(trimmed);
}

/**
 * Format any Sefaria reference (e.g. "Yalkut Shimoni on Torah 846:2", "Berakhot 2a", "Genesis 1:1")
 * into pure Georgian title + formatted coordinate with ZERO English Latin letters.
 */
export function localizeRefKa(
  ref: string,
  options?: { isTalmud?: boolean }
): { titleKa: string; locationKa: string; fullKa: string } {
  const trimmed = (ref || '').trim();
  if (!trimmed) return { titleKa: '', locationKa: '', fullKa: '' };

  if (!containsLatinScript(trimmed)) {
    return { titleKa: trimmed, locationKa: '', fullKa: trimmed };
  }

  // Match trailing coordinate like "846:2", "2a", "2b:4", "1:1-5", "93"
  const coordMatch = trimmed.match(
    /^(.*?)[,\s]+(\d+[ab]?(?::\d+(?:-\d+)?)?(?:-\d+[ab]?(?::\d+)?)?)$/i
  );

  if (coordMatch) {
    const rawPrefix = coordMatch[1].trim();
    const rawCoord = coordMatch[2].trim();
    const titleKa = localizeBookTitleKa(rawPrefix);
    const isTalmudCoord = options?.isTalmud || /^\d+[ab](?::|$)/i.test(rawCoord);
    const formattedCoord = rawCoord
      .replace(/\b(\d+)a\b/gi, isTalmudCoord ? 'დაფი $1ა' : '$1ა')
      .replace(/\b(\d+)b\b/gi, isTalmudCoord ? 'დაფი $1ბ' : '$1ბ');
    return {
      titleKa,
      locationKa: formattedCoord,
      fullKa: titleKa ? `${titleKa} · ${formattedCoord}` : formattedCoord,
    };
  }

  const titleKa = localizeBookTitleKa(trimmed);
  return { titleKa, locationKa: '', fullKa: titleKa };
}

const HE_REF_NAME_MAP: Record<string, string> = {
  'Eliyah Rabbah on Shulchan Arukh, Orach Chayim': 'אליה רבה או״ח',
  'Kaf HaChayim on Shulchan Arukh, Orach Chayim': 'כף החיים או״ח',
  'Mishnah Berurah on Shulchan Arukh, Orach Chayim': 'משנה ברורה או״ח',
  'Shulchan Arukh, Orach Chayim': 'שולחן ערוך, אורח חיים',
  'Shulchan Arukh, Orach Chaim': 'שולחן ערוך, אורח חיים',
  'Shulchan Arukh, Yoreh Deah': 'שולחן ערוך, יורה דעה',
  'Shulchan Arukh, Even HaEzer': 'שולחן ערוך, אבן העזר',
  'Shulchan Arukh, Choshen Mishpat': 'שולחן ערוך, חושן משפט',
  'Shulchan Arukh': 'שולחן ערוך',
  'Shulchan Aruch': 'שולחן ערוך',
  'Kitzur Shulchan Arukh': 'קיצור שולחן ערוך',
  'Arukh HaShulchan': 'ערוך השולחן',
  'Orach Chayim': 'או״ח',
  'Orach Chaim': 'או״ח',
  'Yoreh Deah': 'יו״ד',
  'Even HaEzer': 'אבן העזר',
  'Choshen Mishpat': 'חו״מ',
  'Mishnah Berurah': 'משנה ברורה',
  'Eliyah Rabbah': 'אליה רבה',
  'Elijah Rabbah': 'אליה רבה',
  'Kaf HaChayim': 'כף החיים',
  'Kaf HaChaim': 'כף החיים',
  'Magen Avraham': 'מגן אברהם',
  'Biur Halakha': 'ביאור הלכה',
  'Biur Halacha': 'ביאור הלכה',
  'Beur HaGra': 'ביאור הגר״א',
  'Igrot Moshe': 'אגרות משה',
  'Yabia Omer': 'יביע אומר',
  'Yalkut Yosef': 'ילקוט יוסף',
  'Mishneh Torah': 'משנה תורה',
  Rambam: 'רמב״ם',
  Rema: 'רמ״א',
  Rama: 'רמ״א',
  Rashi: 'רש״י',
  Tosafot: 'תוספות',
  Taz: 'ט״ז',
  Shach: 'ש״ך',
  Tur: 'טור',
  'Beit Yosef': 'בית יוסף',
  Berakhot: 'ברכות',
  Shabbat: 'שבת',
  Eruvin: 'עירובין',
  Pesachim: 'פסחים',
  Shekalim: 'שקלים',
  Yoma: 'יומא',
  Sukkah: 'סוכה',
  Beitzah: 'ביצה',
  'Rosh Hashanah': 'ראש השנה',
  Taanit: 'תענית',
  Megillah: 'מגילה',
  'Moed Katan': 'מועד קטן',
  Chagigah: 'חגיגה',
  Yevamot: 'יבמות',
  Ketubot: 'כתובות',
  Nedarim: 'נדרים',
  Nazir: 'נזיר',
  Sotah: 'סוטה',
  Gittin: 'גיטין',
  Kiddushin: 'קידושין',
  'Bava Kamma': 'בבא קמא',
  'Bava Metzia': 'בבא מציעא',
  'Bava Batra': 'בבא בתרא',
  Sanhedrin: 'סנהדרין',
  Makkot: 'מכות',
  Shevuot: 'שבועות',
  'Avodah Zarah': 'עבודה זרה',
  Horayot: 'הוריות',
  Zevachim: 'זבחים',
  Menachot: 'מנחות',
  Chullin: 'חולין',
  Bekhorot: 'בכורות',
  Arakhin: 'ערכין',
  Temurah: 'תמורה',
  Keritot: 'כריתות',
  Meilah: 'מעילה',
  Niddah: 'נידה',
  'Pirkei Avot': 'פרקי אבות',
  Avot: 'אבות',
  Genesis: 'בראשית',
  Exodus: 'שמות',
  Leviticus: 'ויקרא',
  Numbers: 'במדבר',
  Deuteronomy: 'דברים',
  Psalms: 'תהילים',
  Proverbs: 'משלי',
  Isaiah: 'ישעיהו',
  Jeremiah: 'ירמיהו',
  Ezekiel: 'יחזקאל',
};

const EMBEDDED_REF_KEYS_SORTED = Array.from(
  new Set([
    ...Object.keys(HE_REF_NAME_MAP),
    'Shulchan Arukh, Orach Chayim',
    'Shulchan Arukh, Yoreh Deah',
    'Shulchan Arukh, Even HaEzer',
    'Shulchan Arukh, Choshen Mishpat',
    'Sabbath',
    'Tefillin, Mezuzah and the Torah Scroll',
  ]),
).sort((a, b) => b.length - a.length);

const EMBEDDED_REF_REGEX = new RegExp(
  `\\b(${EMBEDDED_REF_KEYS_SORTED.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:\\s+(\\d{1,4}[ab]?(?::\\d{1,3}(?:-\\d{1,3})?)?))?\\b`,
  'g',
);

/**
 * Formats a known English canonical reference into Hebrew when no server `heRef` is available.
 */
export function localizeRefHe(ref: string): string {
  const trimmed = (ref || '').trim();
  if (!trimmed || !containsLatinScript(trimmed)) return trimmed;

  const coordMatch = trimmed.match(
    /^(.*?)[,\s]+(\d+[ab]?(?::\d+(?:-\d+)?)?(?:-\d+[ab]?(?::\d+)?)?)$/i,
  );
  if (coordMatch) {
    const rawPrefix = coordMatch[1].trim();
    const rawCoord = coordMatch[2].trim();
    const heTitle = HE_REF_NAME_MAP[rawPrefix];
    if (heTitle) {
      const heCoord = rawCoord
        .replace(/\b(\d+)a\b/gi, '$1 ע״א')
        .replace(/\b(\d+)b\b/gi, '$1 ע״ב');
      return `${heTitle} ${heCoord}`;
    }
  }
  return HE_REF_NAME_MAP[trimmed] || trimmed;
}

/**
 * Formats a Sefaria/canonical reference for display in the active UI language ('ka', 'he', 'en')
 * while keeping the canonical English reference intact for API calls and links.
 */
export function localizeRefDisplay(
  ref: string,
  lang: 'ka' | 'he' | 'en',
  heRef?: string | null,
  options?: { isTalmud?: boolean }
): string {
  const trimmed = (ref || '').trim();
  const cleanHe = (heRef || '').trim();
  if (lang === 'he') {
    if (cleanHe) return cleanHe;
    if (!containsLatinScript(trimmed)) return trimmed;
    return localizeRefHe(trimmed);
  }
  if (lang === 'ka') {
    if (!trimmed) return cleanHe;
    return localizeRefKa(trimmed, options).fullKa || trimmed;
  }
  return trimmed || cleanHe;
}

/**
 * Rewrites ONLY recognized embedded English canonical references (e.g. "(Orach Chayim 253)",
 * "(Berakhot 2a)", "Shulchan Arukh, Orach Chayim 253:1") inside mixed display strings such as
 * historical saved lesson topics or session titles, without altering Georgian prose or user-typed
 * Hebrew words (e.g. "כהן גדול").
 */
export function localizeEmbeddedRefsDisplay(
  text: string,
  lang: 'ka' | 'he' | 'en',
): string {
  if (!text || lang === 'en' || !containsLatinScript(text)) return text;

  return text.replace(EMBEDDED_REF_REGEX, (fullMatch, namePart: string, coordPart?: string) => {
    const cleanName = namePart.trim();
    if (lang === 'he') {
      const heName = HE_REF_NAME_MAP[cleanName];
      if (!heName) return fullMatch;
      if (!coordPart) return heName;
      const heCoord = coordPart
        .replace(/\b(\d+)a\b/gi, '$1 ע״א')
        .replace(/\b(\d+)b\b/gi, '$1 ע״ב');
      return `${heName} ${heCoord}`;
    }

    // Georgian inline form: concise without extra middle dots inside parentheses
    const kaName = BOOK_TITLE_KA_MAP[cleanName] || localizeBookTitleKa(cleanName);
    if (!kaName) return fullMatch;
    if (!coordPart) return kaName;
    const kaCoord = coordPart
      .replace(/\b(\d+)a\b/gi, '$1ა')
      .replace(/\b(\d+)b\b/gi, '$1ბ');
    return `${kaName} ${kaCoord}`;
  });
}

/**
 * Safely strip HTML tags and decode common entities from Sefaria strings
 * without ever using innerHTML / dangerouslySetInnerHTML.
 */
export function cleanSefariaText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div|li)>/gi, '\n')
    .replace(/<sup[^>]*>.*?<\/sup>/gi, '')
    .replace(/<i\s+class="footnote"[^>]*>.*?<\/i>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&thinsp;|&ensp;|&emsp;/g, ' ')
    .replace(/\u200e|\u200f/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Remove Hebrew vowel marks (nikud) & cantillation marks (ta'amim) while keeping base letters. */
export function stripHebrewNikud(text: string): string {
  return text.replace(/[\u0591-\u05C7]/g, '');
}

/** Clean snippet highlight tags from Sefaria search results into safe plain segments. */
export function parseSearchSnippetParts(
  rawSnippet: string
): Array<{ text: string; highlighted: boolean }> {
  if (!rawSnippet) return [];
  const pieces = rawSnippet.split(/(<b>.*?<\/b>|<em>.*?<\/em>)/gi);
  const out: Array<{ text: string; highlighted: boolean }> = [];
  for (const piece of pieces) {
    if (!piece) continue;
    const isHl = /^<(?:b|em)>[\s\S]*<\/(?:b|em)>$/i.test(piece);
    const hasLeadingSpace = !isHl && /^\s/.test(piece);
    const hasTrailingSpace = !isHl && /\s$/.test(piece);
    const cleaned = cleanSefariaText(piece);
    if (cleaned) {
      out.push({
        text: `${hasLeadingSpace ? ' ' : ''}${cleaned}${hasTrailingSpace ? ' ' : ''}`,
        highlighted: isHl,
      });
    }
  }
  return out;
}

export interface SefariaCatalogNode {
  category?: string;
  heCategory?: string;
  title?: string;
  heTitle?: string;
  enShortDesc?: string;
  heShortDesc?: string;
  contents?: SefariaCatalogNode[];
  categories?: string[];
  corpus?: string;
  order?: number;
}

export interface SefariaFlatBook {
  title: string;
  heTitle: string;
  titleKa: string;
  categories: string[];
  topCategory: string;
  shortDesc?: string;
  heShortDesc?: string;
}

/** Flatten Sefaria recursive /api/index tree into searchable book records. */
export function flattenSefariaCatalog(
  nodes: SefariaCatalogNode[],
  parentPath: string[] = []
): SefariaFlatBook[] {
  const result: SefariaFlatBook[] = [];
  const walk = (items: SefariaCatalogNode[], trail: string[]) => {
    for (const node of items) {
      if (!node || typeof node !== 'object') continue;
      if (node.title) {
        const cats = Array.isArray(node.categories) && node.categories.length > 0 ? node.categories : trail;
        result.push({
          title: node.title,
          heTitle: node.heTitle || node.title,
          titleKa: localizeBookTitleKa(node.title),
          categories: cats,
          topCategory: cats[0] || 'Other',
          shortDesc: node.enShortDesc || undefined,
          heShortDesc: node.heShortDesc || undefined,
        });
      }
      if (Array.isArray(node.contents) && node.contents.length > 0) {
        const nextTrail = node.category ? [...trail, node.category] : trail;
        walk(node.contents, nextTrail);
      }
    }
  };
  walk(nodes, parentPath);
  return result;
}

const GEORGIAN_BOOK_SYNONYMS: Array<{ patterns: string[]; bookEn: string }> = [
  { patterns: ['დაბადება', 'ბერეშითი', 'ბერეშით'], bookEn: 'Genesis' },
  { patterns: ['გამოსვლა', 'შემოთი', 'შემოთ'], bookEn: 'Exodus' },
  { patterns: ['ლევიანნი', 'ლევიტელთა', 'ვაიკრა'], bookEn: 'Leviticus' },
  { patterns: ['რიცხვნი', 'ბამიდბარი', 'ბამიდბარ'], bookEn: 'Numbers' },
  { patterns: ['მეორე სჯული', 'რჯული', 'დევარიმი', 'დევარიმ'], bookEn: 'Deuteronomy' },
  { patterns: ['იესო ნავეს ძე', 'იოშუა', 'იეჰოშუა'], bookEn: 'Joshua' },
  { patterns: ['მსაჯულნი', 'მსაჯულთა', 'შოფტიმი'], bookEn: 'Judges' },
  { patterns: ['სამუელი', 'მეფეთა'], bookEn: 'I Samuel' },
  { patterns: ['ესაია', 'იეშაიაჰუ'], bookEn: 'Isaiah' },
  { patterns: ['იერემია', 'ირმიაჰუ'], bookEn: 'Jeremiah' },
  { patterns: ['ეზეკიელი', 'იეხეზკელი'], bookEn: 'Ezekiel' },
  { patterns: ['ფსალმუნი', 'ფსალმუნნი', 'ფსალმუნები', 'თეჰილიმი', 'თეჰილიმ'], bookEn: 'Psalms' },
  { patterns: ['იგავნი', 'იგავები', 'იგავი', 'მიშლეი'], bookEn: 'Proverbs' },
  { patterns: ['იობი', 'იოვი'], bookEn: 'Job' },
  { patterns: ['ქებათა ქება', 'შირ ჰაშირიმი'], bookEn: 'Song of Songs' },
  { patterns: ['რუთი'], bookEn: 'Ruth' },
  { patterns: ['გოდება', 'ეიხა'], bookEn: 'Lamentations' },
  { patterns: ['ეკლესიასტე', 'ქოჰელეთი', 'კოჰელეთი'], bookEn: 'Ecclesiastes' },
  { patterns: ['ესთერი', 'მეგილათ ესთერ'], bookEn: 'Esther' },
  { patterns: ['დანიელი'], bookEn: 'Daniel' },
  { patterns: ['ეზრა'], bookEn: 'Ezra' },
  { patterns: ['ნეემია', 'ნეხემია'], bookEn: 'Nehemiah' },
  { patterns: ['ბერახოთი', 'ბერახოთ', 'კურთხევანი'], bookEn: 'Berakhot' },
  { patterns: ['შაბათი', 'შაბათ'], bookEn: 'Shabbat' },
  { patterns: ['ფესახიმი', 'ფსახიმ'], bookEn: 'Pesachim' },
  { patterns: ['სანჰედრინი', 'სინედრიონი'], bookEn: 'Sanhedrin' },
  { patterns: ['ავოთი', 'ფირქეი ავოთ', 'მამათა სწავლებანი', 'პირკეი ავოთ'], bookEn: 'Pirkei Avot' },
  { patterns: ['ზოჰარი', 'ზოჰარ', 'ბრწყინვალების წიგნი'], bookEn: 'Zohar' },
  { patterns: ['თანია'], bookEn: 'Tanya' },
  { patterns: ['კუზარი', 'ქუზარი'], bookEn: 'Kuzari' },
  { patterns: ['გზააბნეულთა მეგზური', 'მორე ნევუხიმი'], bookEn: 'Guide for the Perplexed' },
  { patterns: ['მესილათ იეშარიმი', 'მართალთა ბილიკი'], bookEn: 'Mesillat Yesharim' },
  { patterns: ['შულხან არუხი', 'შულხან ყარუხი', 'ორახ ხაიმი'], bookEn: 'Shulchan Arukh, Orach Chayim' },
  { patterns: ['იორე დეა', 'იორე დეყა'], bookEn: 'Shulchan Arukh, Yoreh Deah' },
  { patterns: ['ბენ იშ ჰაი', 'ბენ იშ ხაი'], bookEn: 'Ben Ish Hai' },
];

/** Match any Sefaria catalog book against Georgian, Hebrew, or English search queries (including Georgian variants). */
export function matchesCatalogBookGeorgian(
  book: { title: string; heTitle: string; titleKa: string },
  query: string
): boolean {
  const q = (query || '').trim().toLowerCase();
  if (!q) return false;
  if (
    book.title.toLowerCase().includes(q) ||
    book.heTitle.toLowerCase().includes(q) ||
    book.titleKa.toLowerCase().includes(q)
  ) {
    return true;
  }

  for (const entry of GEORGIAN_BOOK_SYNONYMS) {
    if (
      book.title.toLowerCase() === entry.bookEn.toLowerCase() &&
      entry.patterns.some((p) => q.includes(p) || p.includes(q))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Parse Georgian Sefaria references like "დაბადება 1:1", "ფსალმუნი 23", "ბერახოთი 32ა"
 * into an actionable Sefaria ref string and localized label.
 */
export function resolveGeorgianBookRefQuery(
  query: string,
  catalogBooks: SefariaFlatBook[]
): { ref: string; labelKa: string; heTitle?: string } | null {
  const clean = (query || '').trim();
  if (!clean) return null;

  const refMatch = clean.match(/^(.+?)\s+(\d+(?:[:-]\d+)?(?:[აბab])?)$/i);
  if (!refMatch) return null;

  const bookPart = refMatch[1].trim().toLowerCase();
  const numPartRaw = refMatch[2].trim();
  const normalizedNum = numPartRaw.replace(/ა/g, 'a').replace(/ბ/g, 'b');
  const hasDafAmud = /[აბab]$/i.test(numPartRaw);

  // 1. Exact title match first (never shadow "ბერახოთი" with "მიშნა ბერახოთი")
  let matchedBook = catalogBooks.find(
    (b) =>
      b.title.toLowerCase() === bookPart ||
      b.heTitle.toLowerCase() === bookPart ||
      b.titleKa.toLowerCase() === bookPart
  );

  // 2. Georgian biblical/Talmud/halakhic aliases (exact pattern first, then substring)
  if (!matchedBook) {
    const syn =
      GEORGIAN_BOOK_SYNONYMS.find((e) => e.patterns.some((p) => p === bookPart)) ||
      GEORGIAN_BOOK_SYNONYMS.find((e) =>
        e.patterns.some((p) => bookPart.includes(p) || p.includes(bookPart))
      );
    if (syn) {
      matchedBook = catalogBooks.find(
        (b) => b.title.toLowerCase() === syn.bookEn.toLowerCase()
      ) || {
        title: syn.bookEn,
        heTitle: '',
        titleKa: localizeBookTitleKa(syn.bookEn),
        categories: [],
        topCategory: 'Tanakh',
      };
    }
  }

  // 3. Loose substring match fallback (prefer Talmud over Mishnah when amud a/b/ა/ბ is specified)
  if (!matchedBook) {
    const candidates = catalogBooks.filter((b) =>
      b.titleKa.toLowerCase().includes(bookPart)
    );
    matchedBook =
      (hasDafAmud ? candidates.find((b) => b.topCategory === 'Talmud') : undefined) ||
      candidates[0];
  }

  if (!matchedBook) return null;
  const fullRef = `${matchedBook.title} ${normalizedNum}`;
  return {
    ref: fullRef,
    labelKa: `${matchedBook.titleKa} ${numPartRaw}`,
    heTitle: matchedBook.heTitle || undefined,
  };
}

/** Built-in curated starter catalog so the library screen renders immediately even before network completes. */
export const FALLBACK_SEFARIA_CATALOG: SefariaCatalogNode[] = [
  {
    category: 'Tanakh',
    heCategory: 'תנ״ך',
    contents: [
      {
        category: 'Torah',
        heCategory: 'תורה',
        contents: [
          { title: 'Genesis', heTitle: 'בראשית', categories: ['Tanakh', 'Torah'] },
          { title: 'Exodus', heTitle: 'שמות', categories: ['Tanakh', 'Torah'] },
          { title: 'Leviticus', heTitle: 'ויקרא', categories: ['Tanakh', 'Torah'] },
          { title: 'Numbers', heTitle: 'במדבר', categories: ['Tanakh', 'Torah'] },
          { title: 'Deuteronomy', heTitle: 'דברים', categories: ['Tanakh', 'Torah'] },
        ],
      },
      {
        category: 'Prophets',
        heCategory: 'נביאים',
        contents: [
          { title: 'Joshua', heTitle: 'יהושע', categories: ['Tanakh', 'Prophets'] },
          { title: 'Judges', heTitle: 'שופטים', categories: ['Tanakh', 'Prophets'] },
          { title: 'Isaiah', heTitle: 'ישעיהו', categories: ['Tanakh', 'Prophets'] },
          { title: 'Jeremiah', heTitle: 'ירמיהו', categories: ['Tanakh', 'Prophets'] },
          { title: 'Ezekiel', heTitle: 'יחזקאל', categories: ['Tanakh', 'Prophets'] },
        ],
      },
      {
        category: 'Writings',
        heCategory: 'כתובים',
        contents: [
          { title: 'Psalms', heTitle: 'תהילים', categories: ['Tanakh', 'Writings'] },
          { title: 'Proverbs', heTitle: 'משלי', categories: ['Tanakh', 'Writings'] },
          { title: 'Job', heTitle: 'איוב', categories: ['Tanakh', 'Writings'] },
          { title: 'Song of Songs', heTitle: 'שיר השירים', categories: ['Tanakh', 'Writings'] },
          { title: 'Ruth', heTitle: 'רות', categories: ['Tanakh', 'Writings'] },
          { title: 'Ecclesiastes', heTitle: 'קהלת', categories: ['Tanakh', 'Writings'] },
          { title: 'Esther', heTitle: 'אסתר', categories: ['Tanakh', 'Writings'] },
        ],
      },
    ],
  },
  {
    category: 'Mishnah',
    heCategory: 'משנה',
    contents: [
      { title: 'Mishnah Berakhot', heTitle: 'משנה ברכות', categories: ['Mishnah', 'Seder Zeraim'] },
      { title: 'Mishnah Shabbat', heTitle: 'משנה שבת', categories: ['Mishnah', 'Seder Moed'] },
      { title: 'Pirkei Avot', heTitle: 'פרקי אבות', categories: ['Mishnah', 'Seder Nezikin'] },
      { title: 'Mishnah Sanhedrin', heTitle: 'משנה סנהדרין', categories: ['Mishnah', 'Seder Nezikin'] },
    ],
  },
  {
    category: 'Talmud',
    heCategory: 'תלמוד',
    contents: [
      {
        category: 'Bavli',
        heCategory: 'תלמוד בבלי',
        contents: [
          { title: 'Berakhot', heTitle: 'ברכות', categories: ['Talmud', 'Bavli'] },
          { title: 'Shabbat', heTitle: 'שבת', categories: ['Talmud', 'Bavli'] },
          { title: 'Pesachim', heTitle: 'פסחים', categories: ['Talmud', 'Bavli'] },
          { title: 'Taanit', heTitle: 'תענית', categories: ['Talmud', 'Bavli'] },
          { title: 'Bava Kamma', heTitle: 'בבא קמא', categories: ['Talmud', 'Bavli'] },
          { title: 'Bava Metzia', heTitle: 'בבא מציעא', categories: ['Talmud', 'Bavli'] },
          { title: 'Sanhedrin', heTitle: 'סנהדרין', categories: ['Talmud', 'Bavli'] },
        ],
      },
    ],
  },
  {
    category: 'Midrash',
    heCategory: 'מדרש',
    contents: [
      { title: 'Bereishit Rabbah', heTitle: 'בראשית רבה', categories: ['Midrash', 'Aggadah'] },
      { title: 'Shemot Rabbah', heTitle: 'שמות רבה', categories: ['Midrash', 'Aggadah'] },
      { title: 'Pirkei DeRabbi Eliezer', heTitle: 'פרקי דרבי אליעזר', categories: ['Midrash', 'Aggadah'] },
    ],
  },
  {
    category: 'Halakhah',
    heCategory: 'הלכה',
    contents: [
      { title: 'Shulchan Arukh, Orach Chayim', heTitle: 'שולחן ערוך אורח חיים', categories: ['Halakhah', 'Shulchan Arukh'] },
      { title: 'Shulchan Arukh, Yoreh Deah', heTitle: 'שולחן ערוך יורה דעה', categories: ['Halakhah', 'Shulchan Arukh'] },
      { title: 'Kitzur Shulchan Arukh', heTitle: 'קיצור שולחן ערוך', categories: ['Halakhah'] },
      { title: 'Mishnah Berurah', heTitle: 'משנה ברורה', categories: ['Halakhah'] },
    ],
  },
  {
    category: 'Kabbalah',
    heCategory: 'קבלה',
    contents: [{ title: 'Zohar', heTitle: 'ספר הזוהר', categories: ['Kabbalah'] }],
  },
  {
    category: 'Jewish Thought',
    heCategory: 'מחשבת ישראל',
    contents: [
      { title: 'Kuzari', heTitle: 'ספר הכוזרי', categories: ['Jewish Thought'] },
      { title: 'Guide for the Perplexed', heTitle: 'מורה נבוכים', categories: ['Jewish Thought'] },
    ],
  },
  {
    category: 'Chasidut',
    heCategory: 'חסידות',
    contents: [{ title: 'Tanya', heTitle: 'תניא', categories: ['Chasidut'] }],
  },
  {
    category: 'Musar',
    heCategory: 'מוסר',
    contents: [
      { title: 'Mesillat Yesharim', heTitle: 'מסילת ישרים', categories: ['Musar'] },
      { title: 'Duties of the Heart', heTitle: 'חובות הלבבות', categories: ['Musar'] },
    ],
  },
];
