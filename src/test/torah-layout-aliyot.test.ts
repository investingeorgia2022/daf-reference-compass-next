import { describe, expect, it } from "vitest";
import {
  DEFAULT_CHUMASH_ZONE_SIZES,
  DEFAULT_TORAH_FONT,
  TORAH_FONT_OPTIONS,
  canCollapseChumashZone,
  clampOnkelosWidthPct,
  clampRashiHeightPct,
  clampUpperHeightPct,
  findActiveAliyahForPosition,
  getAliyahLabel,
  getAliyahStartsInChapter,
  getSteppedPasuk,
  getTorahFontFamily,
  isDefaultChumashZoneSizes,
  isValidTorahFontId,
  sanitizeChumashZoneSizes,
  type ParashaAliyotRecordClient,
} from "../talmud/utils/torahLayoutAndAliyot";

const sampleShemot: ParashaAliyotRecordClient = {
  titleEn: "Shemot",
  titleHe: "שמות",
  wholeRef: "Exodus 1:1-6:1",
  aliyot: [
    {
      number: 1,
      ref: "Exodus 1:1-1:17",
      bookId: "exodus",
      startChapter: 1,
      startVerse: 1,
      endChapter: 1,
      endVerse: 17,
    },
    {
      number: 2,
      ref: "Exodus 1:18-2:10",
      bookId: "exodus",
      startChapter: 1,
      startVerse: 18,
      endChapter: 2,
      endVerse: 10,
    },
    {
      number: 7,
      ref: "Exodus 5:1-6:1",
      bookId: "exodus",
      startChapter: 5,
      startVerse: 1,
      endChapter: 6,
      endVerse: 1,
    },
    {
      number: 8,
      ref: "Exodus 5:22-6:1",
      bookId: "exodus",
      startChapter: 5,
      startVerse: 22,
      endChapter: 6,
      endVerse: 1,
    },
  ],
};

describe("torahLayoutAndAliyot", () => {
  it("validates font IDs and returns fallback family safely", () => {
    expect(TORAH_FONT_OPTIONS.length).toBeGreaterThanOrEqual(5);
    expect(isValidTorahFontId(DEFAULT_TORAH_FONT)).toBe(true);
    expect(isValidTorahFontId("noto-rashi")).toBe(true);
    expect(isValidTorahFontId("heebo")).toBe(true);
    expect(isValidTorahFontId("comic-sans")).toBe(false);
    expect(isValidTorahFontId(null)).toBe(false);
    expect(getTorahFontFamily("david-libre")).toContain("David Libre");
    expect(getTorahFontFamily(undefined)).toContain("Frank Ruhl Libre");
  });

  it("clamps and sanitizes Chumash zone proportions and detects defaults", () => {
    expect(clampOnkelosWidthPct(5)).toBe(18);
    expect(clampOnkelosWidthPct(90)).toBe(55);
    expect(clampOnkelosWidthPct(Number.NaN)).toBe(DEFAULT_CHUMASH_ZONE_SIZES.onkelosWidthPct);

    expect(clampUpperHeightPct(5, 31)).toBe(18);
    expect(clampUpperHeightPct(95, 31)).toBe(54);
    expect(clampRashiHeightPct(2, 44)).toBe(14);
    expect(clampRashiHeightPct(95, 44)).toBe(42);

    expect(isDefaultChumashZoneSizes(DEFAULT_CHUMASH_ZONE_SIZES)).toBe(true);
    expect(isDefaultChumashZoneSizes({ ...DEFAULT_CHUMASH_ZONE_SIZES, onkelosWidthPct: 40 })).toBe(
      false,
    );

    const sanitized = sanitizeChumashZoneSizes({
      onkelosWidthPct: 999,
      upperHeightPct: 60,
      rashiHeightPct: 60,
    });
    expect(sanitized.onkelosWidthPct).toBe(55);
    expect(sanitized.upperHeightPct + sanitized.rashiHeightPct).toBeLessThanOrEqual(86.1);

    expect(sanitizeChumashZoneSizes("invalid")).toEqual(DEFAULT_CHUMASH_ZONE_SIZES);
  });

  it("prevents collapsing the last visible Chumash section", () => {
    expect(canCollapseChumashZone("onkelos", {}, true)).toBe(true);
    expect(
      canCollapseChumashZone("bottom", { onkelos: true, mikra: true, rashi: true }, true),
    ).toBe(false);
    expect(canCollapseChumashZone("bottom", { mikra: true, rashi: true }, false)).toBe(false);
    expect(canCollapseChumashZone("rashi", { mikra: true, rashi: true }, false)).toBe(true);
  });

  it("resolves active Aliyah preferring 1..7 over overlapping Maftir", () => {
    expect(getAliyahLabel(1)).toMatchObject({ labelKa: "პირველი", labelHe: "ראשון" });
    expect(getAliyahLabel(2)).toMatchObject({ labelKa: "მეორე", labelHe: "שני" });
    expect(getAliyahLabel(8)).toMatchObject({ labelKa: "მაფტირი", labelHe: "מפטיר" });

    expect(findActiveAliyahForPosition(sampleShemot, 1, 10)?.number).toBe(1);
    expect(findActiveAliyahForPosition(sampleShemot, 1, 18)?.number).toBe(2);
    expect(findActiveAliyahForPosition(sampleShemot, 2, 1)?.number).toBe(2);
    expect(findActiveAliyahForPosition(sampleShemot, 5, 22)?.number).toBe(7);
    expect(findActiveAliyahForPosition(sampleShemot, 9, 1)).toBeNull();

    const maftirOnly: ParashaAliyotRecordClient = {
      ...sampleShemot,
      aliyot: [sampleShemot.aliyot[3]!],
    };
    expect(findActiveAliyahForPosition(maftirOnly, 5, 23)?.number).toBe(8);
  });

  it("maps inline Aliyah start markers inside a chapter without duplicates", () => {
    const ch1 = getAliyahStartsInChapter([sampleShemot, sampleShemot], 1);
    expect(ch1.get(1)?.map((m) => m.number)).toEqual([1]);
    expect(ch1.get(18)?.map((m) => m.number)).toEqual([2]);
    expect(ch1.has(5)).toBe(false);

    const ch5 = getAliyahStartsInChapter([sampleShemot], 5);
    expect(ch5.get(1)?.map((m) => m.labelHe)).toEqual(["שביעי"]);
    expect(ch5.get(22)?.map((m) => m.labelHe)).toEqual(["מפטיר"]);
  });

  it("steps pasuks cleanly on PageDown/PageUp including gaps and chapter boundaries", () => {
    expect(getSteppedPasuk([], 1, "next")).toEqual({ kind: "none" });
    expect(getSteppedPasuk([1, 2, 5, 6, 2], 1, "next")).toEqual({ kind: "verse", verse: 2 });
    expect(getSteppedPasuk([1, 2, 5, 6], 2, "next")).toEqual({ kind: "verse", verse: 5 });
    expect(getSteppedPasuk([1, 2, 5, 6], 6, "next")).toEqual({ kind: "next-chapter" });
    expect(getSteppedPasuk([1, 2, 5, 6], 1, "prev")).toEqual({ kind: "prev-chapter" });
    expect(getSteppedPasuk([1, 2, 5, 6], 5, "prev")).toEqual({ kind: "verse", verse: 2 });
    expect(getSteppedPasuk([1, 2, 5, 6], 3, "next")).toEqual({ kind: "verse", verse: 5 });
    expect(getSteppedPasuk([1, 2, 5, 6], 3, "prev")).toEqual({ kind: "verse", verse: 2 });
    expect(getSteppedPasuk([1, 2, 5, 6], 10, "next")).toEqual({ kind: "next-chapter" });
    expect(getSteppedPasuk([1, 2, 5, 6], 10, "prev")).toEqual({ kind: "verse", verse: 6 });
    expect(getSteppedPasuk([1, 2, 5, 6], 0, "prev")).toEqual({ kind: "prev-chapter" });
  });
});
