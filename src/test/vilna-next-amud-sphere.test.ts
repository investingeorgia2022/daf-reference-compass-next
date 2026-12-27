import { describe, expect, it } from "vitest";
import {
  computeNextAmudCatchwordPosition,
  type VilnaPdfHotspot,
} from "../talmud/components/VilnaPdfInteractiveViewer";

const mkSpot = (
  word: string,
  section: VilnaPdfHotspot["section"],
  leftPct: number,
  topPct: number,
  widthPct = 6,
  heightPct = 1.6,
  isSmallMarker = false,
): VilnaPdfHotspot => ({
  id: `${section}-${word}-${leftPct}-${topPct}`,
  word,
  cleanWord: word,
  section,
  leftPct,
  topPct,
  widthPct,
  heightPct,
  sentence: {
    id: "g-1",
    source: "gemara",
    hebrewText: word,
    translationKa: "",
    explanationKa: "",
  },
  rowId: `r-${topPct}`,
  isSmallMarker,
});

describe("Vilna PDF next-amud catchword crystal sphere positioning", () => {
  it("anchors immediately left of the standalone Gemara catchword (like הנודר on Taanit 6a)", () => {
    const spots: VilnaPdfHotspot[] = [
      // Last full Gemara line
      mkSpot("זירא", "gemara", 38, 49.0),
      mkSpot("לנדרים", "gemara", 31, 49.0),
      mkSpot("דתנן", "gemara", 25, 49.0),
      // Standalone catchword directly below flush-left of Gemara block
      mkSpot("הנודר", "gemara", 26.5, 51.4, 5.5, 1.7),
      // Lower commentary columns MUST be ignored
      mkSpot("רבינו", "rashi", 12, 85.0),
      mkSpot("תוספות", "tosafot", 78, 88.0),
      // Small reference markers MUST be ignored
      mkSpot("א", "gemara", 24, 52.0, 1, 1, true),
    ];

    const pos = computeNextAmudCatchwordPosition(spots);
    expect(pos).toBeTruthy();
    expect(pos?.anchorWord).toBe("הנודר");
    expect(pos!.leftPct).toBeLessThan(26.5);
    expect(pos!.leftPct).toBeGreaterThan(22.0);
    expect(pos!.topPct).toBeCloseTo(51.4 + 1.7 * 0.72, 2);
    expect(pos!.anchorHeightPct).toBeCloseTo(1.7, 2);
  });

  it("anchors left of the leftmost word on the final Gemara row when no standalone catchword exists", () => {
    const spots: VilnaPdfHotspot[] = [
      mkSpot("רבי", "gemara", 50, 72.0),
      mkSpot("יהודה", "gemara", 42, 72.0),
      mkSpot("אומר", "gemara", 34, 72.0),
    ];

    const pos = computeNextAmudCatchwordPosition(spots);
    expect(pos?.anchorWord).toBe("אומר");
    expect(pos!.leftPct).toBeCloseTo(34 - 0.55, 2);
    expect(pos!.anchorHeightPct).toBeCloseTo(1.6, 2);
  });

  it("detects standalone catchword הנודר even when classified as rashi/margin directly beneath the last Gemara line", () => {
    const spots: VilnaPdfHotspot[] = [
      // Final Gemara line
      mkSpot("זירא", "gemara", 44, 62.0, 5, 1.8),
      mkSpot("לנדרים", "gemara", 33, 62.0, 7, 1.8),
      mkSpot("דתנן", "gemara", 24, 62.0, 6, 1.8),
      // Catchword printed in smaller font (classified as rashi/margin!) sitting right beneath דתנן
      mkSpot("הנודר", "rashi", 25.5, 64.5, 5.2, 1.5),
      // Full-width Rashi line lower down must NOT steal the anchor
      mkSpot("כך", "rashi", 24, 68.0, 4, 1.3),
      mkSpot("פירושו", "rashi", 30, 68.0, 6, 1.3),
      mkSpot("של", "rashi", 38, 68.0, 3, 1.3),
      mkSpot("רשי", "rashi", 44, 68.0, 5, 1.3),
      // Rabbeinu Hananel in far-left margin column at same Y must be ignored
      mkSpot("רבינו", "margin", 10, 64.5, 6, 1.4),
    ];

    const pos = computeNextAmudCatchwordPosition(spots);
    expect(pos).toBeTruthy();
    expect(pos?.anchorWord).toBe("הנודר");
    expect(pos!.leftPct).toBeCloseTo(25.5 - 0.55, 2);
    expect(pos!.topPct).toBeCloseTo(64.5 + 1.5 * 0.72, 2);
    expect(pos!.anchorHeightPct).toBeCloseTo(1.5, 2);
  });

  it("ignores a full Rashi line directly beneath Gemara when no standalone catchword exists", () => {
    const spots: VilnaPdfHotspot[] = [
      mkSpot("לנדרים", "gemara", 33, 62.0, 7, 1.8),
      mkSpot("דתנן", "gemara", 24, 62.0, 6, 1.8),
      mkSpot("א", "rashi", 24, 64.5, 4, 1.3),
      mkSpot("ב", "rashi", 30, 64.5, 4, 1.3),
      mkSpot("ג", "rashi", 36, 64.5, 4, 1.3),
      mkSpot("ד", "rashi", 42, 64.5, 4, 1.3),
    ];

    const pos = computeNextAmudCatchwordPosition(spots);
    expect(pos?.anchorWord).toBe("דתנן");
    expect(pos!.anchorHeightPct).toBeCloseTo(1.8, 2);
  });

  it("detects a slightly tight catchword while excluding words from the final Gemara row itself", () => {
    const spots: VilnaPdfHotspot[] = [
      mkSpot("לנדרים", "gemara", 33, 62.0, 7, 1.8),
      mkSpot("דתנן", "gemara", 24, 62.2, 6, 1.8),
      mkSpot("הנודר", "rashi", 25.2, 63.65, 5.2, 1.45),
    ];

    const pos = computeNextAmudCatchwordPosition(spots);
    expect(pos?.anchorWord).toBe("הנודר");
    expect(pos!.anchorHeightPct).toBeCloseTo(1.45, 2);
  });

  it("detects Taanit 6b catchword נימרינהו while ignoring right-margin Rabbeinu Chananel and the second-to-last Gemara row", () => {
    const spots: VilnaPdfHotspot[] = [
      // Second-to-last Gemara row (same leftPct 33.91 as last row!)
      mkSpot("רוב", "gemara", 33.91, 56.96, 8, 1.38),
      mkSpot("יעזבונו", "gemara", 69.17, 56.96, 10.53, 1.38),
      // Actual last Gemara row
      mkSpot("הלכך", "gemara", 33.91, 58.15, 3.35, 1.38),
      mkSpot("ולא", "gemara", 38.92, 58.15, 40.77, 1.38),
      // Right margin column slightly HIGHER than נימרינהו (must be ignored!)
      mkSpot("שנאמר", "margin", 81.03, 59.11, 2.4, 0.7),
      mkSpot("בעלה", "margin", 84.16, 59.11, 6.56, 0.7),
      // Left Rashi column sitting at nearly the same Y across the gutter (must be ignored!)
      mkSpot("וחסדכם", "rashi", 14.81, 58.79, 4.0, 1.15),
      mkSpot("כענן", "rashi", 19.5, 58.79, 4.0, 1.15),
      mkSpot("שנתן", "rashi", 24.3, 58.82, 7.39, 1.12),
      // Actual catchword נימרינהו
      mkSpot("נימרינהו", "tosafot", 36.11, 59.33, 4.38, 1.2),
      // Full Rashi row below
      mkSpot("דקטיר", "rashi", 50.64, 61.95, 6.7, 1.15),
    ];

    const pos = computeNextAmudCatchwordPosition(spots);
    expect(pos?.anchorWord).toBe("נימרינהו");
    expect(pos!.leftPct).toBeCloseTo(36.11 - 0.55, 2);
    expect(pos!.topPct).toBeCloseTo(59.33 + 1.2 * 0.72, 2);
    expect(pos!.anchorHeightPct).toBeCloseTo(1.2, 2);
  });

  it("falls back to the actual bottommost Gemara row rather than the row above it when both share the same left edge", () => {
    const spots: VilnaPdfHotspot[] = [
      mkSpot("ההודאות", "gemara", 33.91, 56.96, 10, 1.38),
      mkSpot("הלכך", "gemara", 33.91, 58.15, 3.35, 1.38),
      mkSpot("אמר", "gemara", 38.92, 58.15, 10, 1.38),
    ];

    const pos = computeNextAmudCatchwordPosition(spots);
    expect(pos?.anchorWord).toBe("הלכך");
    expect(pos!.topPct).toBeCloseTo(58.15 + 1.38 * 0.72, 2);
  });

  it("returns null when no main Gemara/Mishnah spots exist", () => {
    expect(computeNextAmudCatchwordPosition([mkSpot("רשי", "rashi", 12, 60)])).toBeNull();
  });
});
