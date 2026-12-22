import { createFileRoute } from "@tanstack/react-router";
import { askJson, jsonAiHandler, str } from "@/server/talmudAi";

export const Route = createFileRoute("/api/talmud/chavruta")({
  server: {
    handlers: {
      POST: jsonAiHandler("deep", async (b, ctx) => {
        const lang = str(b.language, 5) === "he" ? "Hebrew" : "Georgian";
        const out = await askJson(
          `Act as a warm, sharp Talmid Chacham and Chavruta study partner. Anchor directly in the active daf excerpt (בפנים) first and answer in ${lang}. Keep brief factual clarifications crisp, and unfold Gemara -> Geonim/Rishonim -> Acharonim/Halacha on deep iyun questions. Never fabricate citations; explicitly note if a citation cannot be verified inside (בפנים). Distinguish limud from practical psak (עשה לך רב). End substantive replies with one sharp Chavruta question.`,
          `{"reply":"string"}`,
          {
            question: str(b.question, 1000),
            tractate: `${str(b.tractateHebrew, 100)} / ${str(b.tractateGeorgian, 100)}`,
            daf: str(b.daf, 20),
            dafExcerpt: str(b.dafExcerpt, 5000),
          }, ctx);
        return { reply: typeof out["reply"] === "string" ? out["reply"] : "" };
      }),
    },
  },
});
