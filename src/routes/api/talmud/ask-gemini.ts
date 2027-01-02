import { createFileRoute } from "@tanstack/react-router";
import { ThinkingLevel } from "@google/genai/web";
import { askGroundedJson, askJson, jsonAiHandler, BASE_SYSTEM, str } from "@/server/talmudAi";
import {
  fetchLiveZmanimForQuery,
  fetchOnlineBookSources,
  sanitizeUserLocation,
} from "@/server/universalScholarTools";
import { classifyKacunaQuery, getInstantLocalKacunaReply } from "@/talmud/utils/kacunaQuickReply";
import { shouldAttachActiveDafContext } from "@/talmud/utils/kacunaVoiceCommands";
import {
  DEFAULT_HALAKHA_SYSTEM_INSTRUCTION,
  askWithAiFallbackRouter,
  mergeRuntimeEnv,
} from "@/server/aiFallbackRouter";
import {
  TIER_DEFINITIONS,
  buildProviderChainForTier,
  classifyHalakhaQuery,
} from "@/server/aiTierClassifier";
import {
  buildGroundedHalakhaSystemPrompt,
  retrieveAndRerankHalakhaSources,
} from "@/server/rag/halakhaRag";
import { ensureChavrutaRuntimeEnv } from "@/server/chavrutaRoomStore";

const FAST_CHAT_SYSTEM =
  "შენ ხარ ჭკვიანი კაცუნა — თბილი, ბუნებრივი და სწრაფი ქართული ხმოვანი მოსაუბრე. " +
  "უპასუხე მოკლედ, ბუნებრივად და ადამიანურად (1-2 მოკლე წინადადება), ზედმეტი ლექციის გარეშე.";

const FAST_CHAT_SHAPE = `{"topicKind":"general","relatesToActiveScreen":false,"answerKa":"string (short natural Georgian reply, 1-2 sentences)"}`;

const UNIVERSAL_SYSTEM =
  "შენ ხარ მსოფლიოში ყველაზე დიდი და ძლიერი განსწავლული რაბინი და უნივერსალური სწავლული (You are the greatest, most deeply learned Rabbi and universal scholar in the world). " +
  BASE_SYSTEM +
  " You can answer ABSOLUTELY ANY human question — Torah, Talmud, Kabbalah, Halakha, live Zmanim, AND science, history, philosophy, mathematics, literature, technology, medicine, current events, books from around the world, and everyday life — in natural, eloquent literary Georgian. " +
  "Use live web grounding (Google Search), verified live Zmanim data, and verified online book metadata whenever provided in Input. " +
  "Conduct a genuine, lively two-person dialogue (חברותא): invite pushback, refine your reasoning when challenged, go deeper when asked, bring additional primary sources when requested, and when interrupted mid-speech analyze why the user interrupted and respond directly to that point before seamlessly continuing.";

const SOURCE = `{"realmId":"talmud|tanakh|mishnah|rambam|shulchan-aruch","bookId":"Sefaria-style book id for non-talmud, e.g. Genesis","chapter":1,"tractateId":"Sefaria tractate id e.g. Berakhot","dafId":"e.g. 2a","section":"daf-section-mishnah|daf-section-gemara|daf-section-rashi|daf-section-tosafot","labelKa":"Georgian label","labelHe":"Hebrew label","quoteHe":"short exact Hebrew quote only if certain, otherwise empty string","explanationKa":"Georgian explanation"}`;

const RESULT_SHAPE = `{
  "topicKind":"torah|zmanim|general|mixed",
  "relatesToActiveScreen":true,
  "interruptionAckKa":"string (empty if not interrupted; otherwise concise natural acknowledgment analyzing WHY the user interrupted or objected and directly pivoting to their exact concern)",
  "answerKa":"string (comprehensive, direct, eloquent Georgian answer — complete for any topic, whether Torah or secular knowledge; if liveZmanim is provided in Input, include the exact verified times, city, and date clearly in Georgian)",
  "summaryHe":"string (concise Hebrew/Aramaic summary for Torah/zmanim questions; empty string for purely secular questions if inappropriate)",
  "sugyaAnalysisKa":"string (for Torah/Talmud questions: Torah/Mishnah/Gemara reconstruction — question, proof, kushya, terutz, chiluk, nafka mina, conclusion; leave empty for purely non-Torah topics)",
  "geonimKa":"string (Geonim layer when relevant to Torah/halakhic topics; empty for non-Torah topics)",
  "rishonimKa":"string (Rishonim layer: Rashi, Tosafot, Rif, Rambam, Rosh, Ramban, Rashba, Ritva, Meiri — compare disputes and reasoning when relevant; empty for non-Torah topics)",
  "acharonimKa":"string (Tur, Beit Yosef, Shulchan Arukh, Rema, Nosei Keilim, Mishnah Berurah, Arukh HaShulchan, Kaf HaChaim, Ben Ish Chai when relevant; empty for non-Torah topics)",
  "acharoneiAcharonimKa":"string (Later & contemporary Poskim / Acharonei Acharonim when relevant; empty for non-Torah topics)",
  "unverifiedNotesKa":"string (honest note listing anything that cannot be verified verbatim without checking inside בפנים, plus עשה לך רב reminder for binding halakhic rulings; empty if unnecessary)",
  "keyPointsKa":["string"],
  "halachaTakeawayKa":"string (practical takeaway — for halakha distinguish לימוד from פסק הלכה; for general topics give a crisp synthesis)",
  "sources":[${SOURCE}]
}`;

const UNIVERSAL_TASK = [
  "Answer the user's question thoroughly, accurately, and engagingly in polished literary Georgian.",
  "Always honor the opening persona prompt: speak with the breadth, precision, humility, and sharpness of the greatest, most deeply learned Rabbi and universal scholar in the world.",
  "1. ANY TOPIC ALLOWED: Never refuse a question merely because it is outside the Talmud. Answer science, history, literature, books, technology, world news, medicine, philosophy, or practical life questions using live Google Search grounding and provided onlineBooks.",
  "2. TORAH / HALAKHA DEPTH: For Torah/Talmud/Halakha questions, provide full multi-era analysis in order: Sugya (Torah/Mishnah/Gemara) → Geonim → Rishonim → Acharonim & Codification → Acharonei Acharonim. Note Ashkenazi and Sephardi/Mizrahi distinctions where relevant.",
  '3. LIVE ZMANIM: When liveZmanim is present in Input, use ONLY those exact verified HH:MM times, state the exact cityKa and dateIso, and explain GR"A vs MG"A clearly if Kriyat Shema or Tefillah was asked.',
  "4. INTERRUPTION & DEBATE (CHAVRUTA MODE): When interruptionContext.wasInterrupted is true, carefully analyze WHY the user cut you off at interruptionContext.spokenSoFar (disagreement, need for clarification, wanting deeper analysis, wanting more sources, or pivoting topic). Fill interruptionAckKa with a sharp, warm, human response addressing that exact reason, then directly answer their objection or request and continue the dialogue.",
  "5. FOLLOW-UP MODES (ALWAYS FULL MULTI-ERA DEPTH): Even on follow-up, debate, clarification, correction, example, or comparison turns, produce a COMPLETE multi-era structured analysis (Sugya → Geonim → Rishonim → Acharonim → Acharonei Acharonim for Torah/halakhic topics, or complete deep structured analysis for general topics). Apply followUpMode if provided: 'clarify' = sharpen precision with crystal-clear explanation; 'deeper' = add conceptual chakira/chiluk, subtle distinctions, and hidden nuances; 'more-sources' = cite additional real primary texts, commentators, and online books; 'debate' = steelman the strongest counterargument and engage in rigorous respectful chavruta disputation; 'correct' = carefully examine the user's correction or objection, concede any error honestly, and reframe the topic from a fresh angle; 'example' = ground every layer in vivid concrete real-world and practical halakhic examples; 'compare' = compare authorities, eras, and competing schools side by side highlighting exact points of disagreement; 'summary' = lead with a crisp executive synthesis in answerKa while still preserving accurate era attribution.",
  "6. MEMORY & ACTIVE DAF: Use conversationHistory for continuity and activeDaf when the question relates to the open Talmud page. Set relatesToActiveScreen=true ONLY when the question and answer directly discuss the currently open activeDaf (its Mishnah, Gemara, Rashi, Tosafot, sugya, or topic on that page); set relatesToActiveScreen=false for general knowledge, Zmanim, other tractates, or topics unrelated to the open page.",
  "7. ANTI-HALLUCINATION: Never invent a Daf number, Siman, Seif, Hebrew quote, book detail, statistic, or Halakhic time. If something cannot be confirmed verbatim without checking inside (בפנים), state that honestly.",
  "8. SPEECH-READY PROSE: Write answerKa, interruptionAckKa, and every populated era field so they sound completely natural when read aloud by a male Georgian narrator.",
  "9. NAVIGABLE SOURCES: For Torah/Talmud topics, include up to 5 real navigable sources with exact Sefaria-style tractateId, dafId (e.g. '2a'), and section id ('daf-section-mishnah', 'daf-section-gemara', 'daf-section-rashi', or 'daf-section-tosafot').",
].join("\n");

interface CleanHistoryItem {
  role: "user" | "assistant";
  text: string;
}

function sanitizeHistory(raw: unknown): CleanHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const items: CleanHistoryItem[] = [];
  for (const entry of raw.slice(-14)) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as { role?: unknown; text?: unknown };
    const role = obj.role === "assistant" ? "assistant" : obj.role === "user" ? "user" : null;
    const text = str(obj.text, 1200).trim();
    if (!role || !text) continue;
    items.push({ role, text });
  }
  return items;
}

function sanitizeActiveDaf(raw: unknown) {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const tractateId = str(obj["tractateId"], 60).trim();
  const dafId = str(obj["dafId"], 20).trim();
  if (!tractateId || !dafId) return undefined;
  return {
    tractateId,
    tractateKa: str(obj["tractateKa"], 80).trim(),
    tractateHe: str(obj["tractateHe"], 80).trim(),
    dafId,
    excerpt: str(obj["excerpt"], 1800).trim(),
  };
}

function sanitizeInterruption(raw: unknown) {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if (!obj["wasInterrupted"]) return undefined;
  return {
    wasInterrupted: true,
    spokenSoFar: str(obj["spokenSoFar"], 1000).trim(),
    previousFullAnswer: str(obj["previousFullAnswer"], 1400).trim(),
  };
}

const WEB_SEARCH_HINT_RE =
  /(ვებ|ინტერნეტ|გუგლ|სიახლ|ახალი\s+ამბ|დღეს\s+რა\s+ხდება|მიმდინარე|202\d|წიგნ|ავტორ|როდის|ვინ\s+არის|სად\s+არის|მსოფლიო|მეცნიერ|ფიზიკ|ისტორი|მედიცინ|ტექნოლოგ|პროგრამ|კოსმოს|ეკონომ|პოლიტიკ|ამინდ|ფილმ|მუსიკ|ლიტერატურ|ფილოსოფ|მათემატ|ზოგად|online|google|search|news|latest|today|current|book|author|science|physics|history|medicine|tech|weather|philosophy|math|wikipedia|חדשות|ספר|מחבר|מדע|היסטוריה)/iu;

const EXPLICIT_MORE_SOURCES_RE =
  /(მეტი\s+წყარო|დამატებითი\s+წყარო|სხვა\s+წყარო|მოიძიე\s+წყარო|მოიტანე\s+წყარო|more\s+sources|additional\s+sources|find\s+sources|מקורות\s+נוספים)/iu;

const CURRENT_NEWS_CUE_RE = /(სიახლ|ახალი\s+ამბ|მიმდინარე|202\d|news|latest|today|current|חדשות)/iu;

const PURE_TORAH_QUERY_RE =
  /(თალმუდ|გემარ|მიშნ|თორა|რაშ|თოსაფოთ|რამბამ|შულხან|ყარუხ|ტურ\b|ბეთ\s+იოსეფ|რიფ\b|როშ\b|რამბან|რაშბა|რიტვა|მეირი|გეონიმ|რიშონიმ|ახარონიმ|ჰალახ|სუგი|დაფ|ტრაქტატ|ბერახოთ|შაბათ|ყერუვინ|ფესახიმ|თაანით|მეგილა|ხაგიგა|იევამოთ|ქეთუბოთ|ნედარიმ|გიტინ|კიდუშინ|ბავა|სანჰედრინ|მაქოთ|შევუოთ|ყავოდა|ჰორაიოთ|ზვახიმ|მენახოთ|ხულინ|talmud|gemara|mishnah|torah|rashi|tosafot|rambam|shulchan|aruch|halakha|halacha|sugya|daf|tractate|תלמוד|גמרא|משנה|תורה|רש["״׳']י|תוספות|רמב["״׳']ם|שולחן\s+ערוך|הלכה|סוגיא|דף)/iu;

/**
 * Decides whether live Google Search grounding is needed for this turn.
 * Skips Google Search for pure open-daf discussions, live Zmanim already fetched from Hebcal,
 * and internal follow-ups while keeping grounding enabled for external/current-events/source queries.
 */
export function shouldUseWebSearchForQuery(params: {
  question: string;
  followUpMode?: string | undefined;
  hasActiveDafExcerpt?: boolean | undefined;
  hasLiveZmanim?: boolean | undefined;
  hasOnlineBooks?: boolean | undefined;
}): boolean {
  const q = params.question.trim();
  const mode = (params.followUpMode || "").trim();

  if (mode === "more-sources" || EXPLICIT_MORE_SOURCES_RE.test(q) || params.hasOnlineBooks) {
    return true;
  }

  if (params.hasLiveZmanim) {
    return false;
  }

  const isInternalFollowUp =
    mode === "clarify" ||
    mode === "summary" ||
    mode === "example" ||
    mode === "debate" ||
    mode === "compare" ||
    mode === "correct" ||
    mode === "deeper";

  if (WEB_SEARCH_HINT_RE.test(q)) {
    if (isInternalFollowUp && params.hasActiveDafExcerpt && !CURRENT_NEWS_CUE_RE.test(q)) {
      return false;
    }
    return true;
  }

  if (isInternalFollowUp) {
    return false;
  }

  if (params.hasActiveDafExcerpt) {
    return false;
  }

  if (PURE_TORAH_QUERY_RE.test(q)) {
    return false;
  }

  return true;
}

/**
 * Selects an adaptive ThinkingLevel without altering any multi-era analysis rules:
 * - LOW: quick dialogue turns (clarify, summary, example, live zmanim, quick interruption pivots)
 * - MEDIUM: standard active-daf, Torah, and web-grounded turns
 * - HIGH: complex non-web deep reasoning turns (deeper, debate, compare)
 */
export function selectThinkingLevelForQuery(params: {
  followUpMode?: string | undefined;
  useWebSearch: boolean;
  wasInterrupted?: boolean | undefined;
  hasLiveZmanim?: boolean | undefined;
}): ThinkingLevel {
  const mode = (params.followUpMode || "").trim();

  if (params.hasLiveZmanim) return ThinkingLevel.LOW;

  if (mode === "clarify" || mode === "summary" || mode === "example") {
    return ThinkingLevel.LOW;
  }

  if (params.wasInterrupted && mode !== "deeper" && mode !== "debate" && mode !== "compare") {
    return ThinkingLevel.LOW;
  }

  if (params.useWebSearch) {
    return ThinkingLevel.MEDIUM;
  }

  if (mode === "deeper" || mode === "debate" || mode === "compare") {
    return ThinkingLevel.HIGH;
  }

  return ThinkingLevel.MEDIUM;
}

export const Route = createFileRoute("/api/talmud/ask-gemini")({
  server: {
    handlers: {
      POST: jsonAiHandler("deep", async (b, ctx) => {
        const question = str(b.question, 1800).trim();
        const userLocation = sanitizeUserLocation(b.userLocation);
        const followUpMode = str(b.followUpMode, 40).trim() || undefined;
        const interruptionContext = sanitizeInterruption(b.interruptionContext);

        const queryRoute = classifyKacunaQuery(question, {
          followUpMode,
          wasInterrupted: Boolean(interruptionContext?.wasInterrupted),
        });

        if (queryRoute === "instant-local") {
          const instant = getInstantLocalKacunaReply(question, {
            timezone: userLocation?.timezone,
          });
          if (instant) {
            return {
              topicKind: instant.isCalendar ? "calendar" : "general",
              needsRag: false,
              searchPhase: instant.isCalendar ? "calendar" : "fast-chat",
              relatesToActiveScreen: false,
              interruptionAckKa: "",
              answerKa: instant.answerKa,
              summaryHe: "",
              sugyaAnalysisKa: "",
              geonimKa: "",
              rishonimKa: "",
              acharonimKa: "",
              acharoneiAcharonimKa: "",
              unverifiedNotesKa: "",
              keyPointsKa: [],
              halachaTakeawayKa: "",
              sources: [],
              webSources: [],
            };
          }
        }

        if (queryRoute === "fast-chat") {
          const fastData = await askJson(
            "Reply naturally and concisely in Georgian to this short everyday conversational remark or question (1-2 crisp sentences, warm tone, ready for voice playback).",
            FAST_CHAT_SHAPE,
            {
              question,
              conversationHistory: sanitizeHistory(b.history).slice(-4),
            },
            { ...ctx, tier: "lite" },
            {
              systemOverride: FAST_CHAT_SYSTEM,
              thinkingLevel: ThinkingLevel.LOW,
            },
          );
          return {
            topicKind: "general",
            needsRag: false,
            searchPhase: "fast-chat",
            relatesToActiveScreen: false,
            interruptionAckKa: "",
            answerKa:
              str(fastData["answerKa"], 600).trim() || "დიახ, გისმენთ! რით შემიძლია დაგეხმაროთ?",
            summaryHe: "",
            sugyaAnalysisKa: "",
            geonimKa: "",
            rishonimKa: "",
            acharonimKa: "",
            acharoneiAcharonimKa: "",
            unverifiedNotesKa: "",
            keyPointsKa: [],
            halachaTakeawayKa: "",
            sources: [],
            webSources: [],
          };
        }

        // Fetch live Zmanim & online books in parallel with zero blocking when not applicable.
        const [liveZmanim, onlineBooks] = await Promise.all([
          fetchLiveZmanimForQuery(question, userLocation),
          fetchOnlineBookSources(question),
        ]);

        const rawActiveDaf = sanitizeActiveDaf(b.activeDaf);
        const previousTurnDafScoped =
          (b as Record<string, unknown>)["previousTurnDafScoped"] === true;
        const attachActiveDaf = shouldAttachActiveDafContext({
          question,
          activeDaf: rawActiveDaf,
          followUpMode,
          previousTurnDafScoped,
        });
        const activeDaf = attachActiveDaf ? rawActiveDaf : undefined;

        // Unify non-Daf / general / Halakha queries with the 5-Tier Adaptive Hybrid Router + Halakha RAG
        if (!attachActiveDaf && !liveZmanim && !interruptionContext?.wasInterrupted) {
          const requestEnv = await ensureChavrutaRuntimeEnv();
          const runtimeEnv = mergeRuntimeEnv(
            requestEnv as Record<string, string | undefined> | undefined,
          );
          try {
            const classification = await classifyHalakhaQuery({
              query: question,
              mode: "auto",
              env: runtimeEnv,
            });
            const tierDef = TIER_DEFINITIONS[classification.tier];
            const useRag = classification.needsRag;

            // 0ms rule-matched calendar/simple safety check
            if (classification.tier === "simple" && classification.source === "rule") {
              const calendarReply = getInstantLocalKacunaReply(question, {
                timezone: userLocation?.timezone,
              });
              if (calendarReply) {
                return {
                  topicKind: calendarReply.isCalendar ? "calendar" : "general",
                  needsRag: false,
                  searchPhase: calendarReply.isCalendar ? "calendar" : "fast-chat",
                  relatesToActiveScreen: false,
                  activeDafAttached: false,
                  interruptionAckKa: "",
                  answerKa: calendarReply.answerKa,
                  summaryHe: "",
                  sugyaAnalysisKa: "",
                  geonimKa: "",
                  rishonimKa: "",
                  acharonimKa: "",
                  acharoneiAcharonimKa: "",
                  unverifiedNotesKa: "",
                  keyPointsKa: [],
                  halachaTakeawayKa: "",
                  sources: [],
                  webSources: [],
                };
              }
            }

            const rag = await retrieveAndRerankHalakhaSources({
              query: question,
              searchQueryHe: classification.searchQueryHe,
              tier: classification.tier,
              needsRag: useRag,
              topN: classification.ragTopN,
              maxCandidates: Math.max(18, classification.ragTopN * 2),
              env: runtimeEnv,
            });

            const baseSystem = `${DEFAULT_HALAKHA_SYSTEM_INSTRUCTION}\n\nRespond naturally and concisely in polished literary Georgian (speech-ready prose suitable for voice playback). Cite only retrieved sources when provided; never fabricate Daf/Siman/Seif references.`;
            const groundedSystem = useRag
              ? buildGroundedHalakhaSystemPrompt(baseSystem, rag.sources, classification.tier)
              : baseSystem;

            const historyMsgs = sanitizeHistory(b.history)
              .slice(-8)
              .map((h) => ({
                role: h.role,
                content: h.text,
              }));

            const routed = await askWithAiFallbackRouter({
              question,
              messages:
                historyMsgs.length > 0
                  ? [...historyMsgs, { role: "user" as const, content: question }]
                  : undefined,
              systemInstruction: groundedSystem,
              temperature: classification.tier === "source_lookup" ? 0.1 : tierDef.temperature,
              maxTokens: tierDef.maxTokens,
              env: runtimeEnv,
              providerCandidates: buildProviderChainForTier(classification.tier, runtimeEnv),
            });

            if (routed.ok && routed.answer.trim()) {
              const mappedSources = rag.sources.slice(0, 6).map((src) => ({
                realmId: "talmud" as const,
                bookId: undefined,
                chapter: 1,
                tractateId: "",
                dafId: "",
                section: "daf-section-gemara" as const,
                labelKa: src.title || src.ref || "წყარო",
                labelHe: src.ref || src.title || "",
                quoteHe: src.excerpt?.slice(0, 320) || "",
                explanationKa: "",
              }));
              const mappedWebSources = rag.sources
                .filter((src) => src.url && /^https?:\/\//i.test(src.url))
                .map((src) => ({
                  title: (src.title || src.ref || "Sefaria").slice(0, 140),
                  uri: src.url as string,
                }));

              return {
                topicKind: classification.tier === "simple" ? "general" : "torah",
                needsRag: useRag && rag.sources.length > 0,
                searchPhase: useRag ? "rag-search" : "fast-chat",
                relatesToActiveScreen: false,
                activeDafAttached: false,
                interruptionAckKa: "",
                answerKa: routed.answer.trim(),
                summaryHe: "",
                sugyaAnalysisKa: "",
                geonimKa: "",
                rishonimKa: "",
                acharonimKa: "",
                acharoneiAcharonimKa: "",
                unverifiedNotesKa: "",
                keyPointsKa: [],
                halachaTakeawayKa: "",
                sources: mappedSources,
                webSources: mappedWebSources.slice(0, 10),
                routerMeta: {
                  tier: classification.tier,
                  provider: routed.providerId,
                  model: routed.modelUsed,
                  ragUsed: useRag && rag.sources.length > 0,
                  reranked: rag.reranked,
                  ragSourceCount: rag.sources.length,
                },
              };
            }
          } catch {
            // Fall through cleanly to the existing askJson/askGroundedJson path below
          }
        }

        const payload = {
          question,
          scope: str(b.scope, 40) || "all",
          currentDateIso: new Date().toISOString(),
          followUpMode,
          interruptionContext,
          activeDaf,
          conversationHistory: sanitizeHistory(b.history),
          liveZmanim,
          onlineBooks,
        };

        const useWebSearch = shouldUseWebSearchForQuery({
          question,
          followUpMode,
          hasActiveDafExcerpt: Boolean(activeDaf?.excerpt),
          hasLiveZmanim: Boolean(liveZmanim),
          hasOnlineBooks: onlineBooks.length > 0,
        });
        const thinkingLevel = selectThinkingLevelForQuery({
          followUpMode,
          useWebSearch,
          wasInterrupted: Boolean(interruptionContext?.wasInterrupted),
          hasLiveZmanim: Boolean(liveZmanim),
        });

        const { data, webSources } = useWebSearch
          ? await askGroundedJson(UNIVERSAL_TASK, RESULT_SHAPE, payload, ctx, UNIVERSAL_SYSTEM, {
              thinkingLevel,
            })
          : {
              data: await askJson(UNIVERSAL_TASK, RESULT_SHAPE, payload, ctx, {
                systemOverride: UNIVERSAL_SYSTEM,
                thinkingLevel,
              }),
              webSources: [],
            };

        const mergedWebSources: Array<{ title: string; uri: string }> = [];
        const seen = new Set<string>();
        const pushWeb = (title: string, uri: string) => {
          if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) return;
          seen.add(uri);
          mergedWebSources.push({ title: title.slice(0, 140), uri });
        };

        if (liveZmanim) {
          pushWeb(
            `Hebcal Zmanim — ${liveZmanim.cityKa} (${liveZmanim.dateIso})`,
            liveZmanim.sourceUrl,
          );
        }
        for (const book of onlineBooks) {
          const meta = [book.title, book.author, book.year ? `(${book.year})` : ""]
            .filter(Boolean)
            .join(" — ");
          pushWeb(`${book.source}: ${meta}`, book.uri);
        }
        for (const ws of webSources) {
          pushWeb(ws.title, ws.uri);
        }

        return {
          ...data,
          needsRag: useWebSearch || onlineBooks.length > 0 || Boolean(liveZmanim),
          searchPhase: "rag-search",
          activeDafAttached: attachActiveDaf,
          zmanimData: liveZmanim ?? undefined,
          webSources: mergedWebSources.slice(0, 10),
        };
      }),
    },
  },
});
