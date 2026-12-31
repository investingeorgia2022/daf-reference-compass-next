import type {
  TorahAiMessageRecord,
  TorahCorpusKind,
  TorahDeepStudyLayer,
  VerifiedTorahCitation,
} from "../../features/torahAi/torahAiTypes";
import type { KacunaFollowUpMode } from "./kacunaVoiceCommands";

export type KacunaRequestOrigin = "global" | "torah-ai" | "chavruta";

export const KACUNA_ENSURE_OPEN_EVENT = "talmud-kacuna-ensure-open";
export const KACUNA_EMBEDDED_MODE_EVENT = "talmud-kacuna-embedded-mode";
export const KACUNA_ASK_EVENT = "talmud-kacuna-ask";
export const KACUNA_ANALYSIS_START_EVENT = "talmud-kacuna-analysis-start";
export const KACUNA_ANALYSIS_RESULT_EVENT = "talmud-kacuna-analysis-result";
export const KACUNA_ANALYSIS_ERROR_EVENT = "talmud-kacuna-analysis-error";
export const KACUNA_HISTORY_CLEARED_EVENT = "talmud-kacuna-history-cleared";
export const KACUNA_PLAYBACK_CONTROL_EVENT = "talmud-kacuna-playback-control";
export const KACUNA_EMBEDDED_MIC_TOGGLE_EVENT = "talmud-kacuna-embedded-mic-toggle";
export const KACUNA_EMBEDDED_MIC_STATE_EVENT = "talmud-kacuna-embedded-mic-state";

export interface KacunaAnalysisSourcePayload {
  realmId: string;
  bookId?: string | undefined;
  chapter?: number | undefined;
  tractateId?: string | undefined;
  dafId?: string | undefined;
  section?: string | undefined;
  labelKa: string;
  labelHe?: string | undefined;
  quoteHe?: string | undefined;
  explanationKa?: string | undefined;
}

export interface KacunaAnalysisBroadcastPayload {
  question: string;
  origin: KacunaRequestOrigin;
  followUpMode?: KacunaFollowUpMode | undefined;
  interruptionAckKa?: string | undefined;
  answerKa: string;
  summaryHe?: string | undefined;
  sugyaAnalysisKa?: string | undefined;
  geonimKa?: string | undefined;
  rishonimKa?: string | undefined;
  acharonimKa?: string | undefined;
  acharoneiAcharonimKa?: string | undefined;
  halachaTakeawayKa?: string | undefined;
  unverifiedNotesKa?: string | undefined;
  keyPointsKa: string[];
  sources: KacunaAnalysisSourcePayload[];
  webSources: Array<{ title: string; uri: string }>;
}

export interface KacunaAskEventDetail {
  question: string;
  origin?: KacunaRequestOrigin | undefined;
  followUpMode?: KacunaFollowUpMode | undefined;
  playInstantAck?: boolean | undefined;
}

export interface KacunaEmbeddedModeDetail {
  active: boolean;
  owner: "chavruta" | null;
}

export const COMPACT_KACUNA_SCALE = 0.42;
export const COMPACT_CORNER_RIGHT_GAP_PX = 14;
export const COMPACT_CORNER_TOP_GAP_PX = 68;
export const KACUNA_EDGE_CLAMP_MARGIN_PX = 8;
export const KACUNA_FAST_FLING_VELOCITY_PX_MS = 0.85;
export const KACUNA_FAST_DOWN_VELOCITY_PX_MS = 0.55;
export const KACUNA_FAST_DOWN_DISTANCE_PX = 60;

export function computeCompactCornerOffset(params: {
  viewportW: number;
  viewportH: number;
  baseW: number;
  baseH: number;
  scale?: number;
  rightGap?: number;
  topGap?: number;
}): { x: number; y: number } {
  const scale = params.scale ?? COMPACT_KACUNA_SCALE;
  const rightGap = params.rightGap ?? COMPACT_CORNER_RIGHT_GAP_PX;
  const topGap = params.topGap ?? COMPACT_CORNER_TOP_GAP_PX;
  const halfW = (params.baseW * scale) / 2;
  const halfH = (params.baseH * scale) / 2;
  const targetCenterX = params.viewportW - rightGap - halfW;
  const targetCenterY = topGap + halfH;
  return clampKacunaPosition({
    x: targetCenterX - params.viewportW / 2,
    y: targetCenterY - params.viewportH / 2,
    visualW: params.baseW * scale,
    visualH: params.baseH * scale,
    viewportW: params.viewportW,
    viewportH: params.viewportH,
  });
}

export function clampKacunaPosition(params: {
  x: number;
  y: number;
  visualW: number;
  visualH: number;
  viewportW: number;
  viewportH: number;
  margin?: number;
}): { x: number; y: number } {
  const margin = params.margin ?? KACUNA_EDGE_CLAMP_MARGIN_PX;
  const maxX = Math.max(0, params.viewportW / 2 - params.visualW / 2 - margin);
  const maxY = Math.max(0, params.viewportH / 2 - params.visualH / 2 - margin);
  return {
    x: Math.max(-maxX, Math.min(maxX, params.x)),
    y: Math.max(-maxY, Math.min(maxY, params.y)),
  };
}

/**
 * Returns true ONLY when the user rapidly flings Smart Kacuna off-screen past an edge.
 * Slow dragging to or against a screen edge NEVER dismisses it.
 */
export function shouldDismissOnFastFling(params: {
  velocityX: number;
  velocityY: number;
  clientX: number;
  clientY: number;
  deltaY: number;
  viewportW: number;
  viewportH: number;
}): boolean {
  const fastDownSwipe =
    params.velocityY >= KACUNA_FAST_DOWN_VELOCITY_PX_MS &&
    params.deltaY >= KACUNA_FAST_DOWN_DISTANCE_PX;
  if (fastDownSwipe) return true;

  const speed = Math.hypot(params.velocityX, params.velocityY);
  if (speed < KACUNA_FAST_FLING_VELOCITY_PX_MS) return false;

  const projectedX = params.clientX + params.velocityX * 180;
  const projectedY = params.clientY + params.velocityY * 180;
  return (
    projectedX <= 24 ||
    projectedX >= params.viewportW - 24 ||
    projectedY <= 24 ||
    projectedY >= params.viewportH - 24
  );
}

function mapRealmToCorpus(realmId: string): Exclude<TorahCorpusKind, "all"> {
  const clean = realmId.toLowerCase();
  if (clean.includes("torah") || clean.includes("tanakh")) return "torah";
  if (clean.includes("talmud") || clean.includes("mishnah")) return "talmud";
  if (clean.includes("rambam") || clean.includes("shulchan") || clean.includes("tur")) {
    return "halacha";
  }
  if (clean.includes("rishon")) return "rishonim";
  if (clean.includes("acharon")) return "acharonim";
  if (clean.includes("kabbal") || clean.includes("zohar")) return "kabbalah";
  return "sefaria";
}

function buildSefariaUrl(src: KacunaAnalysisSourcePayload): string {
  if (src.tractateId && src.dafId) {
    return `https://www.sefaria.org/${encodeURIComponent(src.tractateId)}.${encodeURIComponent(src.dafId)}`;
  }
  if (src.bookId) {
    const ch = src.chapter ? `.${src.chapter}` : "";
    return `https://www.sefaria.org/${encodeURIComponent(src.bookId)}${ch}`;
  }
  return "https://www.sefaria.org";
}

export function mapKacunaAnalysisToTorahMessage(
  payload: KacunaAnalysisBroadcastPayload,
  msgId?: string,
  sessionId?: string,
): TorahAiMessageRecord {
  const citations: VerifiedTorahCitation[] = (payload.sources || []).map((src, idx) => {
    const canonicalRef =
      src.tractateId && src.dafId
        ? `${src.tractateId} ${src.dafId}`
        : src.bookId
          ? `${src.bookId}${src.chapter ? ` ${src.chapter}` : ""}`
          : src.labelKa;
    const item: VerifiedTorahCitation = {
      sourceId: `K${idx + 1}`,
      index: idx + 1,
      canonicalRef,
      book: src.labelKa,
      corpus: mapRealmToCorpus(src.realmId),
      tradition: "general",
      rulingKind: "commentary",
      quoteType: src.quoteHe ? "direct" : "paraphrase",
      verified: true,
      retrievalOrigin: "offline_reference",
      verificationLevel: src.quoteHe ? "verified_primary_text" : "verified_editorial_summary",
      evidenceStatus: src.quoteHe ? "VERIFIED_PRIMARY" : "VERIFIED_SECONDARY",
      sourceUrl: buildSefariaUrl(src),
    };
    if (src.labelHe) item.heRef = src.labelHe;
    if (src.chapter !== undefined) item.chapter = String(src.chapter);
    if (src.dafId) item.daf = src.dafId;
    if (src.quoteHe) {
      item.heText = src.quoteHe;
      item.quotedText = src.quoteHe;
    }
    if (src.explanationKa) {
      item.kaText = src.explanationKa;
      item.excerpt = src.explanationKa;
    }
    if (src.tractateId && src.dafId) {
      item.localTalmud = {
        tractateId: src.tractateId,
        dafId: src.dafId,
      };
    }
    return item;
  });

  const deepStudyLayers: TorahDeepStudyLayer[] = [];
  if (payload.sugyaAnalysisKa?.trim()) {
    deepStudyLayers.push({
      layer: "talmud",
      title: "სუგიას აგებულება • תורה / משנה / גמרא",
      summary: payload.sugyaAnalysisKa.trim(),
      sourceIds: citations.map((c) => c.sourceId),
    });
  }
  if (payload.geonimKa?.trim()) {
    deepStudyLayers.push({
      layer: "geonim",
      title: "გეონიმის პერიოდი • גאונים",
      summary: payload.geonimKa.trim(),
      sourceIds: [],
    });
  }
  if (payload.rishonimKa?.trim()) {
    deepStudyLayers.push({
      layer: "rishonim",
      title: "რიშონიმის კომენტარები • ראשונים",
      summary: payload.rishonimKa.trim(),
      sourceIds: citations.map((c) => c.sourceId),
    });
  }
  if (payload.acharonimKa?.trim()) {
    deepStudyLayers.push({
      layer: "acharonim",
      title: "ახარონიმი და კოდექსები • אחרונים",
      summary: payload.acharonimKa.trim(),
      sourceIds: [],
    });
  }
  if (payload.acharoneiAcharonimKa?.trim()) {
    deepStudyLayers.push({
      layer: "responsa",
      title: "ახარონე ახარონიმი • אחרוני אחרונים",
      summary: payload.acharoneiAcharonimKa.trim(),
      sourceIds: [],
    });
  }

  const contentParts: string[] = [];
  if (payload.interruptionAckKa?.trim()) {
    contentParts.push(payload.interruptionAckKa.trim());
  }
  if (payload.answerKa?.trim()) {
    contentParts.push(payload.answerKa.trim());
  }
  if (payload.summaryHe?.trim()) {
    contentParts.push(payload.summaryHe.trim());
  }
  if (payload.keyPointsKa && payload.keyPointsKa.length > 0) {
    contentParts.push(payload.keyPointsKa.map((pt, i) => `${i + 1}. ${pt}`).join("\n"));
  }
  if (payload.halachaTakeawayKa?.trim()) {
    contentParts.push(`დასკვნა და პრაქტიკული აზრი: ${payload.halachaTakeawayKa.trim()}`);
  }

  const record: TorahAiMessageRecord = {
    id: msgId || `kacuna-a-${Date.now()}`,
    role: "assistant",
    content: contentParts.join("\n\n").trim() || payload.answerKa,
    verificationStatus: citations.length > 0 ? "verified" : "partial",
    citations,
    followUps: ["დააზუსტე", "უფრო ღრმად", "მეტი წყარო", "შევეკამათოთ"],
    provider: "ჭკვიანი კაცუნა",
    createdAt: new Date().toISOString(),
  };
  if (sessionId) record.sessionId = sessionId;
  if (deepStudyLayers.length > 0) record.deepStudyLayers = deepStudyLayers;
  if (payload.unverifiedNotesKa?.trim()) record.uncertaintyNote = payload.unverifiedNotesKa.trim();
  return record;
}
