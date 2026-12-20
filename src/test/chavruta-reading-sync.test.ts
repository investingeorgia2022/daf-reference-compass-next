import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAVRUTA_READING_SYNC_EVENT,
  ChavrutaReadingSyncController,
  findNextMatchingOnScreenToken,
  normalizeSyncWord,
  type ChavrutaReadingSyncDetail,
} from "@/features/chavruta/readingSyncHighlighter";

describe("chavruta reading sync highlighter", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("normalizes Hebrew nikud, punctuation, and case cleanly", () => {
    expect(normalizeSyncWord("מֵאֵימָתַי")).toBe("מאימתי");
    expect(normalizeSyncWord("״בְּעַרְבִין:״")).toBe("בערבין");
    expect(normalizeSyncWord("Shabbat,")).toBe("shabbat");
  });

  it("matches sentences and words monotonically across Sefaria drawer text and clears cleanly", () => {
    const highlightMap = new Map<string, unknown>();
    class MockHighlight {
      ranges: Range[];
      constructor(...ranges: Range[]) {
        this.ranges = ranges;
      }
    }

    Object.defineProperty(window, "Highlight", {
      configurable: true,
      value: MockHighlight,
    });
    Object.defineProperty(window, "CSS", {
      configurable: true,
      value: {
        highlights: {
          set: (name: string, val: unknown) => highlightMap.set(name, val),
          delete: (name: string) => highlightMap.delete(name),
        },
      },
    });

    document.body.innerHTML = `
      <section data-daf-sefaria-drawer="true">
        <p data-chavruta-sync-target="sefaria">מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בְּעַרְבִין. משעה שהכהנים נכנסים.</p>
      </section>
      <div id="daf-section-gemara">
        <p>מאימתי קורין את שמע בשחרית.</p>
      </div>
    `;

    const events: ChavrutaReadingSyncDetail[] = [];
    const listener = (e: Event) => {
      events.push((e as CustomEvent<ChavrutaReadingSyncDetail>).detail);
    };
    window.addEventListener(CHAVRUTA_READING_SYNC_EVENT, listener);

    const controller = new ChavrutaReadingSyncController(() => 400);
    controller.enqueueChunk("מאימתי קורין");

    expect(events[0]).toMatchObject({
      active: true,
      source: "sefaria",
    });
    expect(events[0]?.sentence).toContain("מֵאֵימָתַי");
    expect(events[0]?.word).toBe("מֵאֵימָתַי");
    expect(highlightMap.has("chavruta-sentence")).toBe(true);
    expect(highlightMap.has("chavruta-word")).toBe(true);

    vi.advanceTimersByTime(600);
    expect(events[1]?.word).toBe("קוֹרִין");
    expect(events[1]?.source).toBe("sefaria");

    controller.clear();
    expect(highlightMap.has("chavruta-sentence")).toBe(false);
    expect(highlightMap.has("chavruta-word")).toBe(false);
    expect(events[events.length - 1]).toMatchObject({ active: false });

    window.removeEventListener(CHAVRUTA_READING_SYNC_EVENT, listener);
  });

  it("prioritizes Sefaria drawer text over background Daf text when both match", () => {
    document.body.innerHTML = `
      <div id="daf-section-gemara">
        <p>מאימתי קורין את שמע.</p>
      </div>
      <section data-daf-sefaria-drawer="true">
        <p data-chavruta-sync-target="sefaria">מאימתי קורין את שמע בערבין.</p>
      </section>
    `;

    const hit = findNextMatchingOnScreenToken("מאימתי", null, -1, ["מאימתי"]);
    expect(hit).not.toBeNull();
    expect(hit?.block.source).toBe("sefaria");
    expect(hit?.sentence).toContain("בערבין");
  });

  it("emits speech sync events with recentWords even when no HTML text matches (PDF scan mode)", () => {
    const events: ChavrutaReadingSyncDetail[] = [];
    const listener = (e: Event) => {
      events.push((e as CustomEvent<ChavrutaReadingSyncDetail>).detail);
    };
    window.addEventListener(CHAVRUTA_READING_SYNC_EVENT, listener);

    const controller = new ChavrutaReadingSyncController(() => 350);
    controller.enqueueChunk("מאימתי קורין");

    expect(events[0]).toMatchObject({
      active: true,
      word: "מאימתי",
      source: "speech",
      recentWords: ["מאימתי"],
    });

    vi.advanceTimersByTime(600);
    expect(events[1]).toMatchObject({
      active: true,
      word: "קורין",
      source: "speech",
      recentWords: ["מאימתי", "קורין"],
    });

    controller.clear();
    expect(events[events.length - 1]).toMatchObject({ active: false });
    window.removeEventListener(CHAVRUTA_READING_SYNC_EVENT, listener);
  });

  it("indexes Perush Chavruta panels as reading sync targets", () => {
    document.body.innerHTML = `
      <div data-perush-chavruta-panel="true">
        <p>תנו רבנן היכן משביעין אותו.</p>
      </div>
    `;

    const hit = findNextMatchingOnScreenToken("משביעין", null, -1, ["היכן", "משביעין"]);
    expect(hit).not.toBeNull();
    expect(hit?.block.source).toBe("daf");
    expect(hit?.sentence).toContain("תנו רבנן");
  });
});
