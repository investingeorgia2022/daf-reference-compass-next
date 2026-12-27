import { describe, expect, it } from "vitest";
import {
  normalizeGeorgianJewishTerms,
  prepareHebrewTalmudForGoogleFallback,
} from "../talmud/utils/georgianTranslator";
import { buildSefariaLookupRef } from "../server/sefariaTranslationContext";

describe("Georgian Talmudic translation pipeline fixes", () => {
  it("preserves natural Georgian literary phrasing and inflections without chopping endings", () => {
    const canonical =
      "რაბან გამლიელი ამბობს: „მარხეშვანის თვის მეშვიდე დღეს იწყებენ წვიმების თხოვნას.“";
    expect(normalizeGeorgianJewishTerms(canonical)).toBe(canonical);

    expect(normalizeGeorgianJewishTerms("თორის გრაგნილი და უფუარი პური")).toBe(
      "სეფერ თორა და მაცა",
    );
    expect(normalizeGeorgianJewishTerms("ჰალახური კანონი და რიტუალურ აბაზანაში")).toBe(
      "ჰალახა და მიკვეში",
    );
    expect(normalizeGeorgianJewishTerms("მღვდელმთავარი შევიდა წმინდა ტაძარში")).toBe(
      "ქოჰენ გადოლი შევიდა ბეთ ჰამიკდაშში",
    );
  });

  it("expands Talmudic abbreviations and Mishnaic idioms before Google Translate fallback", () => {
    const prepared = prepareHebrewTalmudForGoogleFallback(
      'ר"ג אומר: בשבעה במרחשון שואלין את הגשמים, ת"ר ומזכירין גבורות גשמים.',
    );
    expect(prepared).toContain("רבן גמליאל");
    expect(prepared).toContain("ביום השביעי של חודש מרחשוון");
    expect(prepared).toContain("מתחילים לבקש גשמים בתפילה");
    expect(prepared).toContain("שנו חכמינו בברייתא");
    expect(prepared).toContain("מזכירים גבורות גשמים בתפילה");
  });

  it("resolves Sefaria base daf lookup refs for meforshim and chavruta passages", () => {
    expect(buildSefariaLookupRef("taanit", "6a", "meforshim")).toBe("Ta'anit 6a");
    expect(buildSefariaLookupRef("taanit", "6a", "chavruta")).toBe("Ta'anit 6a");
    expect(buildSefariaLookupRef("taanit", "6a", "rashi")).toBe("Rashi on Ta'anit 6a");
  });
});
