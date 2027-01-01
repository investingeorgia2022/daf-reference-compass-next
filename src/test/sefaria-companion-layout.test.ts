import { describe, expect, it } from "vitest";
import {
  DEFAULT_SEFARIA_SPLIT_WIDTH_PCT,
  MAX_SEFARIA_SPLIT_WIDTH_PCT,
  MIN_SEFARIA_SPLIT_WIDTH_PCT,
  clampSefariaSplitWidthPct,
  resolveActiveSefariaTarget,
  sanitizeSefariaSplitWidthPct,
} from "../talmud/utils/sefariaCompanionLayout";

describe("sefariaCompanionLayout", () => {
  it("clamps right-side split width percentage inside safe bounds", () => {
    expect(clampSefariaSplitWidthPct(10)).toBe(MIN_SEFARIA_SPLIT_WIDTH_PCT);
    expect(clampSefariaSplitWidthPct(90)).toBe(MAX_SEFARIA_SPLIT_WIDTH_PCT);
    expect(clampSefariaSplitWidthPct(44.24)).toBe(44.2);
    expect(clampSefariaSplitWidthPct(Number.NaN)).toBe(DEFAULT_SEFARIA_SPLIT_WIDTH_PCT);
  });

  it("sanitizes stored split width values safely", () => {
    expect(sanitizeSefariaSplitWidthPct("52.5")).toBe(52.5);
    expect(sanitizeSefariaSplitWidthPct("100")).toBe(MAX_SEFARIA_SPLIT_WIDTH_PCT);
    expect(sanitizeSefariaSplitWidthPct("invalid")).toBe(DEFAULT_SEFARIA_SPLIT_WIDTH_PCT);
    expect(sanitizeSefariaSplitWidthPct(null)).toBe(DEFAULT_SEFARIA_SPLIT_WIDTH_PCT);
    expect(sanitizeSefariaSplitWidthPct(38)).toBe(38);
  });

  it("resolves active Talmud daf target with fallback", () => {
    expect(
      resolveActiveSefariaTarget({
        activeRealm: "talmud",
        talmudRef: "Shabbat 31a",
        talmudTitleKa: "შაბათი 31ა",
        talmudTitleHe: "שבת",
      }),
    ).toEqual({
      ref: "Shabbat 31a",
      titleKa: "შაბათი 31ა",
      titleHe: "שבת",
      sourceKindLabelKa: "სეფარია დაფის გვერდით",
    });

    expect(resolveActiveSefariaTarget({ activeRealm: "talmud" }).ref).toBe("Berakhot 2a");
  });

  it("prefers synced Torah ref and falls back to live Torah dock state", () => {
    expect(
      resolveActiveSefariaTarget({
        activeRealm: "torah",
        syncedRealmRefs: {
          torah: {
            realmId: "torah",
            ref: "Exodus 20:2",
            titleKa: "შემოთი 20:2",
            titleHe: "שמות",
            sourceKindLabelKa: "სეფარია · თორა",
          },
        },
      }),
    ).toEqual({
      ref: "Exodus 20:2",
      titleKa: "შემოთი 20:2",
      titleHe: "שמות",
      sourceKindLabelKa: "სეფარია · თორა",
    });

    expect(
      resolveActiveSefariaTarget({
        activeRealm: "torah",
        torah: {
          sefariaRef: "Leviticus",
          chapter: 19,
          pasuk: 18,
          bookNameKa: "ვაიქრა",
          bookNameHe: "ויקרא",
        },
      }),
    ).toEqual({
      ref: "Leviticus 19:18",
      titleKa: "ვაიქრა 19:18",
      titleHe: "ויקרא",
      sourceKindLabelKa: "სეფარია · თორა",
    });
  });

  it("resolves Tur, Shulchan Aruch, and other sacred realms via synced ref or canonical fallback", () => {
    expect(
      resolveActiveSefariaTarget({
        activeRealm: "tur",
        tur: { bookRef: "Tur, Yoreh Deah", siman: 87, titleKa: "იორე დეა 87" },
      }).ref,
    ).toBe("Tur, Yoreh Deah 87");

    expect(
      resolveActiveSefariaTarget({
        activeRealm: "shulchan-aruch",
        syncedRealmRefs: {
          "shulchan-aruch": {
            realmId: "shulchan-aruch",
            ref: "Shulchan Aruch, Yoreh Deah.87",
            titleKa: "იორე დეა 87:1",
          },
        },
      }),
    ).toEqual({
      ref: "Shulchan Aruch, Yoreh Deah.87",
      titleKa: "იორე დეა 87:1",
      titleHe: undefined,
      sourceKindLabelKa: "სეფარია · გვერდიგვერდ",
    });

    expect(resolveActiveSefariaTarget({ activeRealm: "mishnayot" }).ref).toBe("Mishnah Berakhot 1");
    expect(resolveActiveSefariaTarget({ activeRealm: "neviim" }).ref).toBe("Joshua 1");
    expect(resolveActiveSefariaTarget({ activeRealm: "ketuvim" }).ref).toBe("Psalms 1");
    expect(resolveActiveSefariaTarget({ activeRealm: "siddur" }).ref).toContain("Siddur Ashkenaz");
    expect(
      resolveActiveSefariaTarget({ activeRealm: "calendar", talmudRef: "Pesachim 10a" }).ref,
    ).toBe("Pesachim 10a");
  });
});
