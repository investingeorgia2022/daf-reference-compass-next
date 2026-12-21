import { createFileRoute } from "@tanstack/react-router";
import { askJson, jsonAiHandler, str } from "@/server/talmudAi";

export const Route = createFileRoute("/api/talmud/analyze")({
  server: {
    handlers: {
      POST: jsonAiHandler("lite", (b, ctx) =>
        askJson(
          "Analyze the selected word strictly inside its immediate localContext clause first, and the broader Talmud sentence second. " +
            "Always decompose prefixed Hebrew/Aramaic particles (ש־, מ־, ד־, ב־, ל־, ו־, ה־, כ־) and identify the true root, binyan, tense/participle, and gender/number BEFORE translating — never guess an unrelated lookalike root. " +
            "For example, in 'שמרוה את הארץ', 'שמרוה' is שֶׁ־מְרַוָּה (from root רוה, 'which waters/saturates' → 'რომელიც რწყავს / ატენიანებს'), NOT שמר ('to keep/guard'). " +
            "Return concise, context-accurate Georgian translations (wordTranslationGeorgian and sentenceTranslationGeorgian covering localContext), matching modern Hebrew equivalents, accurate contextual Georgian transliteration (wordTransliterationGeorgian), exact root and grammar breakdown (wordRootAndGrammar), and natural explanation of its meaning and role in the sugya.",
          `{"wordTranslationHebrew":"","wordTranslationGeorgian":"","wordTransliterationGeorgian":"","wordRootAndGrammar":"","wordExplanationGeorgian":"","wordExplanationHebrew":"","sentenceTranslationHebrew":"","sentenceTranslationGeorgian":"","sentenceExplanationGeorgian":"","sentenceExplanationHebrew":"","sugyaRole":""}`,
          {
            word: str(b.word, 200),
            localContext: str(b.localContext, 500),
            sentence: str(b.sentence),
            sourceType: str(b.sourceType, 40),
            tractate: str(b.tractate, 100),
            daf: str(b.daf, 20),
          }, ctx),
      ),
    },
  },
});
