import { describe, expect, it } from "vitest";
import {
  buildDibburHamatchilLinks,
  wordsMatch,
  type DhHotspotLike,
} from "../talmud/utils/dibburHamatchilMatcher";

function makeLine(
  section: "gemara" | "rashi",
  rowId: string,
  topPct: number,
  text: string,
): DhHotspotLike[] {
  const words = text.split(/\s+/).filter(Boolean);
  return words.map((raw, idx) => {
    const hasDot = raw.endsWith(".");
    const hasColon = raw.endsWith(":");
    const clean = raw.replace(/[.:]$/, "");
    return {
      id: `${section}-${rowId}-${idx}`,
      word: clean,
      section,
      rowId: `${section}-${rowId}`,
      leftPct: 80 - idx * 6,
      topPct,
      widthPct: 5,
      heightPct: 2,
      ...(hasDot ? { stopAfter: "." as const } : {}),
      ...(hasColon ? { stopAfter: ":" as const } : {}),
    };
  });
}

describe("dibburHamatchil universal Taanit 6b patterns", () => {
  it("matches high-frequency 2-letter function words with proclitic ד/ש/ב without merging lexical stems", () => {
    expect(wordsMatch("דלא", "לא")).toBe(true);
    expect(wordsMatch("שלא", "לא")).toBe(true);
    expect(wordsMatch("בלא", "לא")).toBe(true);
    expect(wordsMatch("דכי", "כי")).toBe(true);
    expect(wordsMatch("שכל", "כל")).toBe(true);
    // Distinct 2-letter lexical stems must NEVER collide
    expect(wordsMatch("דבר", "בר")).toBe(false);
    expect(wordsMatch("שבת", "בת")).toBe(false);
    expect(wordsMatch("דמי", "בר")).toBe(false);
  });

  it("links Rashi topic lead-in, clarifying insertion, Aramaic -א/-י suffix alternation, and דלא/לא on Taanit 6b-style daf", () => {
    const gemara = makeLine(
      "gemara",
      "r1",
      20,
      "ואמר רבי אבהו רביעה ראשונה כדי שתרד בקרקע טפח " +
        "אמר אביי לא אמרן אלא קודם ועצר דאורתא אבל קודם ועצר דצפרא יש בהן משום ועצר " +
        "הא דקטיר בענני אמר רב יהודה טבא לשתא דטבת ארמלתא איכא דאמרי דלא בירי תרביצי " +
        "ואיכא דאמרי דלא שקיל שודפנא " +
        "הא דאתא טובא הא דאתא כדמבעי ליה",
    );

    const rashi = makeLine(
      "rashi",
      "c1",
      20,
      "גשמים ברביעה ראשונה. פירוש: " +
        "אבל ירדו קודם ועצר דצפרא יש בהן משום ועצר. פירוש: " +
        "דקטיר בעננא. פירוש: " +
        "לא שקיל שודפנא. פירוש: " +
        "כל דאתא מיטרא טובא. פירוש:",
    );

    const { links, roles } = buildDibburHamatchilLinks([...gemara, ...rashi]);
    const mainWordsFor = (firstWord: string) => {
      const link = links.find((l) => {
        const firstId = l.dhIds[0];
        return rashi.find((h) => h.id === firstId)?.word === firstWord;
      });
      if (!link) return null;
      return link.mainIds
        .map((id) => gemara.find((h) => h.id === id)?.word)
        .filter(Boolean)
        .join(" ");
    };

    // 1. Prepended topic noun: "גשמים ברביעה ראשונה." -> "רביעה ראשונה"
    expect(mainWordsFor("גשמים")).toBe("רביעה ראשונה");
    // 2. Inserted clarifying verb: "אבל ירדו קודם ועצר דצפרא יש בהן משום ועצר." -> Gemara span
    expect(mainWordsFor("אבל")).toBe("אבל קודם ועצר דצפרא יש בהן משום ועצר");
    // 3. Aramaic -א / -י suffix alternation: "דקטיר בעננא." -> "דקטיר בענני"
    expect(mainWordsFor("דקטיר")).toBe("דקטיר בענני");
    // 4. Function-word proclitic: "לא שקיל שודפנא." -> "דלא שקיל שודפנא"
    expect(mainWordsFor("לא")).toBe("דלא שקיל שודפנא");
    // 5. Combined topic lead-in + implicit noun insertion: "כל דאתא מיטרא טובא." -> "דאתא טובא"
    expect(mainWordsFor("כל")).toBe("דאתא טובא");

    // Uses standard Rashi green role (never alters color system)
    const rashiRole = roles.get("rashi-c1-0");
    expect(rashiRole?.rashi).toBeTruthy();
    expect(rashiRole?.hachiGarsinan).toBeFalsy();
  });
});
