import { describe, expect, it } from "vitest";
import {
  COMPACT_KACUNA_SCALE,
  clampKacunaPosition,
  computeCompactCornerOffset,
  mapKacunaAnalysisToTorahMessage,
  shouldDismissOnFastFling,
} from "../talmud/utils/kacunaBridge";

describe("kacunaBridge utilities", () => {
  it("computes top-right compact corner offset clearing the top bar", () => {
    const offset = computeCompactCornerOffset({
      viewportW: 1280,
      viewportH: 800,
      baseW: 240,
      baseH: 272,
      scale: COMPACT_KACUNA_SCALE,
    });
    expect(offset.x).toBeGreaterThan(400);
    expect(offset.y).toBeLessThan(-200);
  });

  it("clamps slow drags strictly inside viewport boundaries", () => {
    const clampedRight = clampKacunaPosition({
      x: 9999,
      y: -9999,
      visualW: 100,
      visualH: 120,
      viewportW: 800,
      viewportH: 600,
      margin: 8,
    });
    expect(clampedRight.x).toBe(800 / 2 - 50 - 8);
    expect(clampedRight.y).toBe(-(600 / 2 - 60 - 8));

    const clampedLeft = clampKacunaPosition({
      x: -9999,
      y: 9999,
      visualW: 100,
      visualH: 120,
      viewportW: 800,
      viewportH: 600,
      margin: 8,
    });
    expect(clampedLeft.x).toBe(-(800 / 2 - 50 - 8));
    expect(clampedLeft.y).toBe(600 / 2 - 60 - 8);
  });

  it("dismisses ONLY on fast off-screen fling or fast downward swipe, never slow edge drag", () => {
    // Slow drag right up to the right edge -> MUST stay visible
    expect(
      shouldDismissOnFastFling({
        velocityX: 0.25,
        velocityY: 0,
        clientX: 1275,
        clientY: 200,
        deltaY: 0,
        viewportW: 1280,
        viewportH: 800,
      }),
    ).toBe(false);

    // Fast fling outward past the right edge -> dismisses
    expect(
      shouldDismissOnFastFling({
        velocityX: 1.4,
        velocityY: 0.05,
        clientX: 1120,
        clientY: 220,
        deltaY: 10,
        viewportW: 1280,
        viewportH: 800,
      }),
    ).toBe(true);

    // Fast downward swipe anywhere -> dismisses
    expect(
      shouldDismissOnFastFling({
        velocityX: 0.02,
        velocityY: 0.9,
        clientX: 600,
        clientY: 420,
        deltaY: 90,
        viewportW: 1280,
        viewportH: 800,
      }),
    ).toBe(true);

    // Fast motion staying strictly inside the center -> does NOT dismiss
    expect(
      shouldDismissOnFastFling({
        velocityX: 0.9,
        velocityY: 0,
        clientX: 400,
        clientY: 400,
        deltaY: 0,
        viewportW: 1280,
        viewportH: 800,
      }),
    ).toBe(false);
  });

  it("maps Smart Kacuna deep analysis payload into standard Torah AI message record", () => {
    const record = mapKacunaAnalysisToTorahMessage(
      {
        question: "რა არის კრიათ შმა?",
        origin: "torah-ai",
        answerKa: "მთავარი განმარტება საღამოს კრიათ შმას შესახებ.",
        sugyaAnalysisKa: "მიშნისა და გემარის სტრუქტურა.",
        geonimKa: "გეონიმის შეხედულება.",
        rishonimKa: "რაშის და თოსაფოთის გარჩევა.",
        acharonimKa: "შულხან არუხი და მაგენ ავრაჰამი.",
        acharoneiAcharonimKa: "მიშნა ბრურა.",
        unverifiedNotesKa: "გადასამოწმებელია ზუსტი გამოცემა.",
        keyPointsKa: ["პირველი პუნქტი", "მეორე პუნქტი"],
        sources: [
          {
            realmId: "talmud",
            tractateId: "Berakhot",
            dafId: "2a",
            labelKa: "ბერახოთ 2ა",
            labelHe: "ברכות ב׳ ע״א",
            quoteHe: "מאימתי קורין את שמע בערבית",
            explanationKa: "საწყისი მიშნა",
          },
        ],
        webSources: [],
      },
      "msg-test-1",
      "sess-1",
    );

    expect(record.id).toBe("msg-test-1");
    expect(record.sessionId).toBe("sess-1");
    expect(record.role).toBe("assistant");
    expect(record.provider).toBe("ჭკვიანი კაცუნა");
    expect(record.verificationStatus).toBe("verified");
    expect(record.content).toContain("მთავარი განმარტება");
    expect(record.content).toContain("1. პირველი პუნქტი");
    expect(record.deepStudyLayers?.map((l) => l.layer)).toEqual([
      "talmud",
      "geonim",
      "rishonim",
      "acharonim",
      "responsa",
    ]);
    expect(record.citations).toHaveLength(1);
    expect(record.citations[0]?.canonicalRef).toBe("Berakhot 2a");
    expect(record.citations[0]?.heText).toBe("מאימתי קורין את שמע בערבית");
    expect(record.uncertaintyNote).toBe("გადასამოწმებელია ზუსტი გამოცემა.");
    expect(record.followUps).toContain("უფრო ღრმად");
  });
});
