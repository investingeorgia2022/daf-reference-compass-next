import { describe, expect, it } from "vitest";
import {
  EDGE_TTS_VOICES,
  MAX_TTS_TEXT_LENGTH,
  escapeTextForSsml,
  isEdgeTtsLang,
  resolveEdgeTtsVoice,
} from "../server/edgeTts";

describe("edgeTts helpers", () => {
  it("defines expected default and alternate Neural voices", () => {
    expect(EDGE_TTS_VOICES["ka-GE"].defaultVoice).toBe("ka-GE-GiorgiNeural");
    expect(EDGE_TTS_VOICES["ka-GE"].alternateVoices).toContain("ka-GE-EkaNeural");
    expect(EDGE_TTS_VOICES["he-IL"].defaultVoice).toBe("he-IL-AvriNeural");
    expect(EDGE_TTS_VOICES["en-US"].defaultVoice).toBe("en-US-AndrewNeural");
    expect(MAX_TTS_TEXT_LENGTH).toBe(2000);
  });

  it("validates supported language codes", () => {
    expect(isEdgeTtsLang("ka-GE")).toBe(true);
    expect(isEdgeTtsLang("he-IL")).toBe(true);
    expect(isEdgeTtsLang("en-US")).toBe(true);
    expect(isEdgeTtsLang("fr-FR")).toBe(false);
    expect(isEdgeTtsLang("")).toBe(false);
    expect(isEdgeTtsLang(null)).toBe(false);
  });

  it("resolves defaults, allowlisted overrides, and rejects unknown voices", () => {
    expect(resolveEdgeTtsVoice("ka-GE")).toBe("ka-GE-GiorgiNeural");
    expect(resolveEdgeTtsVoice("ka-GE", "ka-GE-EkaNeural")).toBe("ka-GE-EkaNeural");
    expect(resolveEdgeTtsVoice("ka-GE", undefined, { EDGE_TTS_VOICE_KA: "ka-GE-EkaNeural" })).toBe(
      "ka-GE-EkaNeural",
    );
    expect(resolveEdgeTtsVoice("ka-GE", "evil-voice<script>")).toBeNull();
    expect(resolveEdgeTtsVoice("he-IL")).toBe("he-IL-AvriNeural");
    expect(resolveEdgeTtsVoice("en-US")).toBe("en-US-AndrewNeural");
  });

  it("escapes XML special characters and strips control chars to prevent SSML injection", () => {
    const input = 'Test <break time="999s"/> & "quoted" \'apos\'\u0000\u0007!';
    const escaped = escapeTextForSsml(input);
    expect(escaped).not.toContain("<break");
    expect(escaped).not.toContain("\u0000");
    expect(escaped).not.toContain("\u0007");
    expect(escaped).toBe(
      "Test &lt;break time=&quot;999s&quot;/&gt; &amp; &quot;quoted&quot; &apos;apos&apos;!",
    );
  });
});
