import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Crosshair,
  Crown,
  FileText,
  Hand,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Signal,
  SlidersHorizontal,
  Sparkles,
  Square,
  Unlock,
  UserMinus,
  Users,
  Video,
  VideoOff,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  CHAVRUTA_ROOM_MAX_PARTICIPANTS,
  buildRoomInviteUrl,
  copyTextToClipboard,
  extractInviteCodeFromInput,
  sanitizeDisplayName,
  sanitizeRoomTitle,
  type JoinRoomResponse,
  type RoomPublicSummary,
  type RoomVisibility,
  type SyncedDafState,
} from './roomTypes';
import { RoomVideoTile } from './RoomVideoTile';
import type { RoomQualityLevel, useChavrutaRoom } from './useChavrutaRoom';
import {
  CHAVRUTA_STUDY_LEVELS,
  RABBI_STATE_META,
  getChavrutaStudyLevelMeta,
  type ChavrutaPassageContext,
  type ChavrutaStudyLevel,
} from './chavrutaTypes';
import { formatPassageContextText, normalizeChavrutaLang } from './chavrutaPrompt';
import {
  formatRoomDuration,
  getRoomStrings,
  isRtlLang,
} from './chavrutaRoomI18n';
import { RabbiAvatarStage } from './RabbiAvatarStage';
import { useAvatarSync } from './useAvatarSync';
import { loadGeminiSettings } from '../../talmud/utils/geminiSettings';
import { GeminiSettingsSection } from '../../talmud/components/GeminiSettingsSection';
import { ChavrutaContextDrawer } from './ChavrutaContextDrawer';
import { ChavrutaVisualStudio } from './ChavrutaVisualStudio';
import { getVisualKindLabel } from './visualTypes';
import { loadDafSyncEnabled, saveDafSyncEnabled } from './contextTextTypes';

const NAME_STORAGE_KEY = 'chavruta-room-display-name-v1';

function loadStoredDisplayName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveStoredDisplayName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NAME_STORAGE_KEY, name);
  } catch {
    // ignore
  }
}

async function readJsonResponseSafe<T>(
  res: Response,
  invalidApiMsg: (status: number) => string,
  invalidJsonMsg: (status: number) => string
): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!ct.includes('application/json')) {
    return { ok: false, message: invalidApiMsg(res.status) };
  }
  try {
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, message: invalidJsonMsg(res.status) };
  }
}

export type ChavrutaRoomHookReturn = ReturnType<typeof useChavrutaRoom>;

export interface ChavrutaGroupRoomWorkspaceProps {
  open: boolean;
  onClose: () => void;
  room: ChavrutaRoomHookReturn;
  passageContext: ChavrutaPassageContext;
  getPdfCanvas: () => HTMLCanvasElement | null;
  uiLang?: string;
  initialInviteCode?: string | null;
  initialSubMode?: 'browse' | 'create' | undefined;
  initialVisibility?: RoomVisibility | undefined;
  onRequestDafJump?: (syncedDaf: SyncedDafState) => void;
  onFullWidthChange?: (fullWidth: boolean) => void;
}

type LobbySubMode = 'browse' | 'create' | 'prejoin';
type ActiveSideTab = 'none' | 'participants' | 'chat';

const QUALITY_BARS: Record<RoomQualityLevel, number> = {
  excellent: 4,
  good: 3,
  poor: 2,
  lost: 0,
  unknown: 1,
};

interface DockCircleButtonProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
  ariaHasPopup?: 'menu' | 'dialog';
  ariaExpanded?: boolean;
  badge?: number | string | null;
  dataTestId?: string;
  subChevron?: boolean;
  onChevronClick?: (e: React.MouseEvent) => void;
  chevronAriaLabel?: string;
}

const DockCircleButton: React.FC<DockCircleButtonProps> = ({
  icon,
  label,
  onClick,
  active = false,
  danger = false,
  disabled = false,
  title,
  ariaLabel,
  ariaPressed,
  ariaHasPopup,
  ariaExpanded,
  badge,
  dataTestId,
  subChevron = false,
  onChevronClick,
  chevronAriaLabel,
}) => {
  const circleStyle = danger
    ? 'bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 border-rose-300/65 text-white shadow-[0_0_22px_rgba(244,63,94,0.48),inset_0_1px_0_rgba(255,255,255,0.35)]'
    : active
      ? 'bg-gradient-to-b from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 border-sky-200/80 text-white shadow-[0_0_24px_rgba(56,189,248,0.58),inset_0_1px_0_rgba(255,255,255,0.5)]'
      : 'bg-white/[0.09] hover:bg-white/[0.17] border-sky-200/25 text-sky-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-md';

  return (
    <div className="flex flex-col items-center gap-1 min-w-[50px] sm:min-w-[58px]">
      <div className="relative">
        <button
          type="button"
          data-testid={dataTestId}
          disabled={disabled}
          onClick={onClick}
          title={title ?? label}
          aria-label={ariaLabel ?? label}
          aria-pressed={ariaPressed}
          aria-haspopup={ariaHasPopup}
          aria-expanded={ariaExpanded}
          className={`relative flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full border transition-[transform,background-color,box-shadow,border-color] duration-150 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${circleStyle}`}
        >
          {icon}
          {badge !== undefined && badge !== null && badge !== 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex min-w-[18px] h-[18px] items-center justify-center rounded-full border border-[#071535] bg-sky-400 px-1 text-[9.5px] font-bold text-[#041028] tabular-nums shadow-sm">
              {badge}
            </span>
          )}
        </button>
      </div>
      <div className="flex items-center justify-center gap-0.5 max-w-[70px]">
        <span className="truncate text-[10px] sm:text-[10.5px] font-medium leading-tight text-sky-50/90">
          {label}
        </span>
        {subChevron && onChevronClick && (
          <button
            type="button"
            onClick={onChevronClick}
            aria-label={chevronAriaLabel ?? label}
            className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded text-sky-200/75 hover:text-white cursor-pointer"
          >
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};

export const ChavrutaGroupRoomWorkspace: React.FC<ChavrutaGroupRoomWorkspaceProps> = ({
  open,
  onClose,
  room,
  passageContext,
  getPdfCanvas,
  uiLang,
  initialInviteCode,
  initialSubMode,
  initialVisibility,
  onRequestDafJump,
  onFullWidthChange,
}) => {
  const activeLang = normalizeChavrutaLang(uiLang ?? 'ka');
  const s = useMemo(() => getRoomStrings(activeLang), [activeLang]);
  const isRtl = isRtlLang(activeLang);

  // Lobby state
  const [subMode, setSubMode] = useState<LobbySubMode>(initialSubMode ?? 'browse');
  const [publicRooms, setPublicRooms] = useState<RoomPublicSummary[]>([]);
  const [livekitServerReady, setLivekitServerReady] = useState<boolean>(false);
  const [roomWsSupported, setRoomWsSupported] = useState<boolean>(true);
  const [loadingRooms, setLoadingRooms] = useState<boolean>(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [busySubmit, setBusySubmit] = useState<boolean>(false);

  // Create form
  const [displayName, setDisplayName] = useState<string>(() => loadStoredDisplayName());
  const [roomTitle, setRoomTitle] = useState<string>('');
  const [visibility, setVisibility] = useState<RoomVisibility>(initialVisibility ?? 'public');
  const [studyLevel, setStudyLevel] = useState<ChavrutaStudyLevel>('intermediate');
  const [allowSelfUnmute, setAllowSelfUnmute] = useState<boolean>(true);
  const [allowAskRabbi, setAllowAskRabbi] = useState<boolean>(true);

  // Join / Pre-join state
  const [inviteInput, setInviteInput] = useState<string>(initialInviteCode ?? '');
  const [pendingTargetCode, setPendingTargetCode] = useState<string | null>(
    initialInviteCode ? extractInviteCodeFromInput(initialInviteCode) : null
  );
  const [prejoinMicOn, setPrejoinMicOn] = useState<boolean>(false);
  const [prejoinCamOn, setPrejoinCamOn] = useState<boolean>(false);
  const [prejoinStream, setPrejoinStream] = useState<MediaStream | null>(null);
  const prejoinVideoRef = useRef<HTMLVideoElement | null>(null);

  // Active room UI state
  const [layoutMode, setLayoutMode] = useState<'spotlight' | 'gallery'>('spotlight');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [sideTab, setSideTab] = useState<ActiveSideTab>('chat');
  const [showHostMenu, setShowHostMenu] = useState<boolean>(false);
  const [showDeviceSettings, setShowDeviceSettings] = useState<boolean>(false);
  const [showGeminiSettings, setShowGeminiSettings] = useState<boolean>(false);
  const [showContextDrawer, setShowContextDrawer] = useState<boolean>(false);
  const [dafSyncEnabled, setDafSyncEnabled] = useState<boolean>(() => loadDafSyncEnabled());
  const [chatDraft, setChatDraft] = useState<string>('');
  const [chatTarget, setChatTarget] = useState<'room' | 'rabbi'>('room');
  const [copiedInvite, setCopiedInvite] = useState<'link' | 'code' | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const hostMenuRef = useRef<HTMLDivElement | null>(null);
  const autoStartPendingRef = useRef<boolean>(false);

  // Real room elapsed duration timer
  useEffect(() => {
    if (!room.inRoom || !room.roomConnectedAt) {
      setElapsedSeconds(0);
      return;
    }
    const update = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - (room.roomConnectedAt ?? Date.now())) / 1000)));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [room.inRoom, room.roomConnectedAt]);

  useEffect(() => {
    if (!showHostMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (hostMenuRef.current && !hostMenuRef.current.contains(e.target as Node)) {
        setShowHostMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowHostMenu(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showHostMenu]);

  const isRabbiLive = room.rabbi.status === 'connected';
  const isRabbiActive =
    isRabbiLive || room.rabbi.status === 'connecting' || room.rabbi.status === 'rotating';

  const startRabbiWithBestKey = useCallback(() => {
    const gSettings = loadGeminiSettings();
    const userKey =
      gSettings.byokEnabled && gSettings.apiKey.trim().length > 0
        ? gSettings.apiKey.trim()
        : undefined;
    room.startRabbi(formatPassageContextText(passageContext), userKey);
  }, [room.startRabbi, passageContext]);

  const rabbiAvatarSync = useAvatarSync({
    state: room.rabbi.expression,
    isLive: isRabbiLive,
    active: open && room.inRoom && isRabbiActive,
    mode: '2d',
    subscribeAudioLevel: room.subscribeRabbiAudioLevel,
    subscribeBargeIn: room.subscribeRabbiBargeIn,
  });

  useEffect(() => {
    if (!room.inRoom) {
      autoStartPendingRef.current = false;
      setShowGeminiSettings(false);
      setShowDeviceSettings(false);
      setShowContextDrawer(false);
      return;
    }
    if (
      autoStartPendingRef.current &&
      room.isHost &&
      room.connectionStatus === 'connected' &&
      room.rabbi.status === 'disconnected'
    ) {
      autoStartPendingRef.current = false;
      startRabbiWithBestKey();
    }
  }, [
    room.inRoom,
    room.isHost,
    room.connectionStatus,
    room.rabbi.status,
    startRabbiWithBestKey,
  ]);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      onFullWidthChange?.(next);
      return next;
    });
  }, [onFullWidthChange]);

  const stopPrejoinPreview = useCallback(() => {
    setPrejoinStream((cur) => {
      if (cur) cur.getTracks().forEach((t) => t.stop());
      return null;
    });
  }, []);

  useEffect(() => {
    const el = prejoinVideoRef.current;
    if (!el) return;
    el.srcObject = prejoinStream;
    if (prejoinStream) void el.play().catch(() => undefined);
  }, [prejoinStream]);

  useEffect(() => {
    if (!open) {
      stopPrejoinPreview();
      return;
    }
    if (initialInviteCode) {
      const norm = extractInviteCodeFromInput(initialInviteCode);
      if (norm) {
        setInviteInput(norm);
        setPendingTargetCode(norm);
        setSubMode('prejoin');
        return;
      }
    }
    if (initialSubMode) {
      setSubMode(initialSubMode);
    }
    if (initialVisibility) {
      setVisibility(initialVisibility);
    }
  }, [open, initialInviteCode, initialSubMode, initialVisibility, stopPrejoinPreview]);

  useEffect(() => {
    if (subMode !== 'prejoin' || !prejoinCamOn || !open || room.inRoom) {
      stopPrejoinPreview();
      return;
    }
    let cancelled = false;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: true, audio: false })
        .then((stream) => {
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          setPrejoinStream(stream);
        })
        .catch(() => {
          if (!cancelled) setPrejoinCamOn(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [subMode, prejoinCamOn, open, room.inRoom, stopPrejoinPreview]);

  const fetchPublicRooms = useCallback(async () => {
    setLoadingRooms(true);
    setLobbyError(null);
    try {
      const res = await fetch('/api/talmud/rooms', { cache: 'no-store' });
      const parsed = await readJsonResponseSafe<{
        ok?: boolean;
        rooms?: RoomPublicSummary[];
        livekitConfigured?: boolean;
        roomWsSupported?: boolean;
        message?: string;
      }>(res, s.invalidApiResponse, s.invalidJsonResponse);
      if (!parsed.ok) {
        setLobbyError(parsed.message);
        return;
      }
      const json = parsed.data;
      if (!res.ok || !json.ok) {
        setLobbyError(json.message || s.errRoomStorageUnavailable);
        return;
      }
      setPublicRooms(Array.isArray(json.rooms) ? json.rooms : []);
      setLivekitServerReady(Boolean(json.livekitConfigured));
      setRoomWsSupported(json.roomWsSupported !== false);
    } catch {
      setLobbyError(s.errRoomStorageUnavailable);
    } finally {
      setLoadingRooms(false);
    }
  }, [s.errRoomStorageUnavailable, s.invalidApiResponse, s.invalidJsonResponse]);

  useEffect(() => {
    if (!open || room.inRoom) return;
    void fetchPublicRooms();
  }, [open, room.inRoom, fetchPublicRooms]);

  useEffect(() => {
    if (sideTab === 'chat') {
      chatEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
    }
  }, [room.chat.length, sideTab]);

  // Sort raised hands FIFO for host moderation
  const raisedHands = useMemo(
    () =>
      room.participants
        .filter((p) => p.handRaisedAt !== null)
        .sort((a, b) => (a.handRaisedAt ?? 0) - (b.handRaisedAt ?? 0)),
    [room.participants]
  );

  // Pick spotlight participant
  const spotlightParticipant = useMemo(() => {
    return (
      room.participants.find((p) => p.isSpotlight) ??
      room.participants.find((p) => p.hasRabbiFloor) ??
      room.participants.find((p) => room.activeSpeakerIds.has(p.id)) ??
      room.participants.find((p) => p.role === 'host') ??
      room.participants[0] ??
      null
    );
  }, [room.participants, room.activeSpeakerIds]);

  const formatRoomError = (code?: string, status?: number, fallback?: string): string => {
    if (code === 'room_expired' || status === 410) {
      return fallback || s.errRoomStorageUnavailable;
    }
    if (code === 'room_not_found' || status === 404) {
      return fallback || s.invalidInviteCode;
    }
    if (code === 'room_locked' || status === 403) {
      return fallback || s.locked;
    }
    if (code === 'room_full' || status === 409) {
      return fallback || `${CHAVRUTA_ROOM_MAX_PARTICIPANTS}/${CHAVRUTA_ROOM_MAX_PARTICIPANTS}`;
    }
    if (code === 'room_store_unavailable' || status === 503 || status === 502) {
      return fallback || s.errRoomStorageUnavailable;
    }
    return fallback || s.errRoomStorageUnavailable;
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeDisplayName(displayName);
    const cleanTitle = sanitizeRoomTitle(roomTitle) || s.roomTitlePlaceholder(passageContext.folioLabel);
    if (!cleanName) {
      setLobbyError(s.yourName);
      return;
    }
    saveStoredDisplayName(cleanName);
    setBusySubmit(true);
    setLobbyError(null);
    try {
      const res = await fetch('/api/talmud/rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          displayName: cleanName,
          visibility,
          lang: activeLang,
          studyLevel,
          allowSelfUnmute,
          allowParticipantAskRabbi: allowAskRabbi,
          initialDaf: {
            tractateId: passageContext.tractateId,
            dafId: passageContext.dafId,
            folioLabel: passageContext.folioLabel,
          },
        }),
      });
      const parsed = await readJsonResponseSafe<
        JoinRoomResponse & { code?: string; message?: string }
      >(res, s.invalidApiResponse, s.invalidJsonResponse);
      if (!parsed.ok) {
        setLobbyError(parsed.message);
        return;
      }
      const json = parsed.data;
      if (!res.ok || !json.ok) {
        setLobbyError(formatRoomError(json.code, res.status, json.message));
        return;
      }
      stopPrejoinPreview();
      autoStartPendingRef.current = true;
      await room.enterRoom(json, cleanName, !prejoinMicOn, prejoinCamOn);
      setRoomTitle('');
    } catch {
      setLobbyError(s.errRoomStorageUnavailable);
    } finally {
      setBusySubmit(false);
    }
  };

  const handleEnterByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCode = extractInviteCodeFromInput(pendingTargetCode || inviteInput);
    const cleanName = sanitizeDisplayName(displayName);
    if (!targetCode) {
      setLobbyError(s.invalidInviteCode);
      return;
    }
    if (!cleanName) {
      setLobbyError(s.yourName);
      return;
    }
    saveStoredDisplayName(cleanName);
    setBusySubmit(true);
    setLobbyError(null);
    try {
      const res = await fetch('/api/talmud/rooms-join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          roomIdOrCode: targetCode,
          displayName: cleanName,
        }),
      });
      const parsed = await readJsonResponseSafe<
        JoinRoomResponse & { code?: string; message?: string }
      >(res, s.invalidApiResponse, s.invalidJsonResponse);
      if (!parsed.ok) {
        setLobbyError(parsed.message);
        return;
      }
      const json = parsed.data;
      if (!res.ok || !json.ok) {
        setLobbyError(formatRoomError(json.code, res.status, json.message));
        return;
      }
      stopPrejoinPreview();
      await room.enterRoom(json, cleanName, !prejoinMicOn, prejoinCamOn);
    } catch {
      setLobbyError(s.errRoomStorageUnavailable);
    } finally {
      setBusySubmit(false);
    }
  };

  const handleCopyInviteLink = async () => {
    const code = room.roomMeta?.inviteCode;
    if (!code) return;
    const url = buildRoomInviteUrl(code);
    await copyTextToClipboard(url);
    setCopiedInvite('link');
    window.setTimeout(() => setCopiedInvite((cur) => (cur === 'link' ? null : cur)), 2200);
  };

  const handleCopyInviteCode = async () => {
    const code = room.roomMeta?.inviteCode;
    if (!code) return;
    await copyTextToClipboard(code);
    setCopiedInvite('code');
    window.setTimeout(() => setCopiedInvite((cur) => (cur === 'code' ? null : cur)), 2200);
  };

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleShareInviteLink = async () => {
    const code = room.roomMeta?.inviteCode;
    if (!code) return;
    const url = buildRoomInviteUrl(code);
    if (canNativeShare) {
      try {
        await navigator.share({
          title: room.roomMeta?.title || s.studyRoomTitle,
          text: `${s.inviteCodeLabel}: ${code}`,
          url,
        });
        return;
      } catch {
        // Fallback to copy below.
      }
    }
    await handleCopyInviteLink();
  };

  const handleSendChatOrQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text) return;
    const ok = chatTarget === 'rabbi' ? room.askRabbiText(text) : room.sendChat(text);
    if (ok) setChatDraft('');
  };

  const openDeviceSettingsModal = useCallback(() => {
    void room.refreshMediaDevices?.();
    setShowDeviceSettings(true);
  }, [room]);

  if (!open) return null;

  const isSecureContext =
    typeof window !== 'undefined' ? window.isSecureContext || window.location.protocol === 'https:' : true;

  // =========================================================================
  // VIEW 1: ACTIVE PREMIUM GLASSMORPHISM STUDY ROOM
  // =========================================================================
  if (room.inRoom && room.roomMeta) {
    const rabbiMeta = RABBI_STATE_META[room.rabbi.expression];
    const hasFloor = room.rabbi.floorParticipantId === room.selfId;
    const isRabbiMissingKey =
      room.rabbi.status === 'error' &&
      (room.rabbi.errorCode === 'missing_api_key' || room.rabbi.errorCode === 'user_key_failed');

    const statusDotColor =
      room.connectionStatus === 'connected'
        ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
        : room.connectionStatus === 'connecting' || room.connectionStatus === 'reconnecting'
          ? 'bg-amber-400 animate-pulse'
          : room.connectionStatus === 'error'
            ? 'bg-rose-400'
            : 'bg-slate-400';

    const statusLabel =
      room.connectionStatus === 'connected'
        ? s.connected
        : room.connectionStatus === 'connecting'
          ? s.connecting
          : room.connectionStatus === 'reconnecting'
            ? s.reconnecting
            : room.connectionStatus === 'error'
              ? s.errorState
              : s.disconnected;

    const effectiveQuality: RoomQualityLevel = room.livekitConnected
      ? room.livekitQuality === 'unknown'
        ? 'good'
        : room.livekitQuality
      : room.connectionStatus === 'connected'
        ? 'good'
        : room.connectionStatus === 'reconnecting'
          ? 'poor'
          : room.connectionStatus === 'error'
            ? 'lost'
            : 'unknown';

    const qualityBarsActive = QUALITY_BARS[effectiveQuality];
    const qualityLabel =
      effectiveQuality === 'excellent'
        ? s.qualityExcellent
        : effectiveQuality === 'good'
          ? s.qualityGood
          : effectiveQuality === 'poor'
            ? s.qualityPoor
            : effectiveQuality === 'lost'
              ? s.qualityLost
              : s.qualityUnknown;

    const qualityColor =
      effectiveQuality === 'excellent' || effectiveQuality === 'good'
        ? 'text-emerald-400'
        : effectiveQuality === 'poor'
          ? 'text-amber-300'
          : effectiveQuality === 'lost'
            ? 'text-rose-400'
            : 'text-sky-200/70';

    const rabbiSubtitle =
      room.rabbi.status === 'connecting'
        ? s.connecting
        : room.rabbi.status === 'rotating'
          ? s.reconnecting
          : room.rabbi.status === 'connected'
            ? room.rabbi.floorParticipantName
              ? s.rabbiFloorTakenBy(room.rabbi.floorParticipantName)
              : rabbiMeta.labelHe
            : room.rabbi.status === 'error'
              ? room.rabbi.errorMessage || s.errorState
              : s.rabbiStart;

    const dafSyncedWithHost =
      room.syncedDaf &&
      room.syncedDaf.tractateId === passageContext.tractateId &&
      room.syncedDaf.dafId === passageContext.dafId;

    const livekitBadgeState = room.livekitConnected
      ? 'connected'
      : room.livekitConnecting
        ? 'connecting'
        : 'unavailable';

    return (
      <section
        dir={isRtl ? 'rtl' : 'ltr'}
        data-testid="chavruta-group-room-active"
        aria-label={s.studyRoomTitle}
        className={`flex h-full min-h-0 w-full flex-col overflow-hidden bg-[radial-gradient(125%_110%_at_50%_0%,#133275_0%,#081739_46%,#040a1a_100%)] text-white ${
          isFullscreen
            ? 'fixed inset-0 z-[430]'
            : 'rounded-3xl border border-sky-400/30 shadow-[0_24px_60px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(147,197,253,0.3)]'
        }`}
      >
        {/* Top Glass Bar (Status · Participants · Room Title · Timer · Invite/Layout/Fullscreen) */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-sky-300/20 bg-[#0b1f4d]/65 px-3 py-2 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-300/25 bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-sky-50 backdrop-blur-md">
              <span className={`h-2 w-2 rounded-full ${statusDotColor}`} aria-hidden="true" />
              <span>{statusLabel}</span>
            </span>
            <span className="hidden sm:inline text-sky-200/30" aria-hidden="true">|</span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-sky-100/90 tabular-nums">
              <Users className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>{s.participantsCount(room.participants.length)}</span>
            </span>
            <span className="hidden md:inline text-sky-200/30" aria-hidden="true">·</span>
            <span className="hidden md:inline truncate max-w-[180px] font-semibold text-white/95">
              {room.roomMeta.title}
            </span>
            {room.settings.isLocked && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10.5px] text-amber-200">
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">{s.locked}</span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span
              aria-label="Room duration"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-sky-300/25 bg-white/[0.08] px-2.5 font-mono text-[11.5px] font-medium text-sky-50 tabular-nums backdrop-blur-md"
            >
              <Clock className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>{formatRoomDuration(elapsedSeconds)}</span>
            </span>
            <button
              type="button"
              data-testid="chavruta-room-copy-invite-link-btn"
              onClick={() => void handleCopyInviteLink()}
              title={`${s.copyInviteLink}: ${buildRoomInviteUrl(room.roomMeta.inviteCode)}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-sky-300/35 bg-sky-500/20 px-2.5 text-[11px] font-semibold text-sky-50 hover:bg-sky-400/30 whitespace-nowrap cursor-pointer backdrop-blur-md"
            >
              {copiedInvite === 'link' ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5 text-sky-200" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {copiedInvite === 'link' ? s.linkCopied : s.inviteLink}
              </span>
            </button>
            <button
              type="button"
              data-testid="chavruta-room-copy-code-btn"
              onClick={() => void handleCopyInviteCode()}
              title={`${s.copyInviteCode}: ${room.roomMeta.inviteCode}`}
              className="hidden md:inline-flex h-8 items-center gap-1 rounded-full border border-sky-200/20 bg-white/[0.07] px-2.5 text-[10.5px] font-mono font-medium text-sky-100/90 hover:bg-white/[0.14] whitespace-nowrap cursor-pointer"
            >
              {copiedInvite === 'code' ? (
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3 text-sky-300/80" aria-hidden="true" />
              )}
              <span>{copiedInvite === 'code' ? s.codeCopied : room.roomMeta.inviteCode}</span>
            </button>
            {canNativeShare && (
              <button
                type="button"
                data-testid="chavruta-room-share-link-btn"
                onClick={() => void handleShareInviteLink()}
                title={s.shareInvite}
                aria-label={s.shareInvite}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-200/20 bg-white/[0.07] text-sky-100 hover:bg-white/[0.15] cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === 'spotlight' ? 'gallery' : 'spotlight'))}
              title={layoutMode === 'spotlight' ? s.layoutGallery : s.layoutSpotlight}
              aria-label={layoutMode === 'spotlight' ? s.layoutGallery : s.layoutSpotlight}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-200/20 bg-white/[0.07] text-sky-100 hover:bg-white/[0.15] cursor-pointer"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? s.exitFullscreen : s.enterFullscreen}
              aria-label={isFullscreen ? s.exitFullscreen : s.enterFullscreen}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-200/20 bg-white/[0.07] text-sky-100 hover:bg-white/[0.15] cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Synced Daf Strip */}
        {room.syncedDaf && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-sky-300/15 bg-[#091a40]/60 px-3 py-1.5 text-[11px] backdrop-blur-md">
            <div className="flex min-w-0 items-center gap-1.5 text-sky-100/90">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
              <span className="truncate">
                {s.dafLabel}: <strong className="font-semibold text-white">{room.syncedDaf.folioLabel}</strong>
                {!room.isModerator && (
                  <span className="text-sky-200/65"> · {s.updatedBy(room.syncedDaf.updatedByName)}</span>
                )}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {room.isModerator ? (
                <button
                  type="button"
                  onClick={() => {
                    room.syncDafToRoom({
                      tractateId: passageContext.tractateId,
                      dafId: passageContext.dafId,
                      folioLabel: passageContext.folioLabel,
                    });
                    if (isRabbiLive) {
                      room.sendRabbiSnapshot(getPdfCanvas(), passageContext.folioLabel);
                    }
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-sky-300/40 bg-sky-400/18 px-2.5 text-[10.5px] font-semibold text-sky-50 hover:bg-sky-400/28 whitespace-nowrap cursor-pointer"
                >
                  <span>{s.syncMyDaf}</span>
                </button>
              ) : !room.followHost || !dafSyncedWithHost ? (
                <button
                  type="button"
                  onClick={() => {
                    room.setFollowHost(true);
                    if (room.syncedDaf) onRequestDafJump?.(room.syncedDaf);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-sky-300/45 bg-sky-500/25 px-2.5 text-[10.5px] font-semibold text-white whitespace-nowrap cursor-pointer"
                >
                  <span>{s.returnToHost}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => room.setFollowHost(false)}
                  className="inline-flex h-7 items-center rounded-full px-2.5 text-[10.5px] text-sky-100/75 hover:text-white whitespace-nowrap cursor-pointer"
                >
                  {s.followingHost}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Notice Strip (unconfigured LiveKit, exact camera/mic/LiveKit failure reasons, reconnecting) */}
        {!room.roomMeta.livekitConfigured && (
          <div className="shrink-0 border-b border-amber-300/20 bg-amber-950/35 px-3 py-1 text-[10.5px] text-amber-100/90 backdrop-blur-sm">
            {s.livekitSetupHint}
          </div>
        )}

        {(room.errorMessage || room.mediaNotice || room.connectionStatus === 'reconnecting') && (() => {
          const isCalmMediaOnly =
            !room.errorMessage &&
            room.connectionStatus !== 'reconnecting' &&
            Boolean(room.mediaNotice);
          return (
            <div
              role="status"
              data-testid="chavruta-room-notice"
              className={
                isCalmMediaOnly
                  ? 'flex shrink-0 items-center justify-between gap-2 border-b border-sky-300/25 bg-sky-950/50 px-3 py-1.5 text-[11px] text-sky-100 backdrop-blur-sm'
                  : 'flex shrink-0 items-center justify-between gap-2 border-b border-rose-400/35 bg-rose-950/55 px-3 py-1.5 text-[11px] text-rose-100 backdrop-blur-sm'
              }
            >
              <span className="min-w-0 flex-1 break-words">
                {room.connectionStatus === 'reconnecting'
                  ? s.reconnecting
                  : room.errorMessage || room.mediaNotice}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {(room.connectionStatus === 'error' || (room.roomMeta.livekitConfigured && !room.livekitConnected && !room.livekitConnecting)) && (
                  <button
                    type="button"
                    onClick={room.retryConnection}
                    className="inline-flex h-6 items-center gap-1 rounded-full border border-sky-300/50 bg-sky-500/25 px-2.5 text-[10.5px] font-semibold text-white hover:bg-sky-500/40 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{s.retry}</span>
                  </button>
                )}
                {room.mediaNotice && (
                  <button
                    type="button"
                    onClick={room.clearMediaNotice}
                    className="shrink-0 text-sky-200 hover:text-white cursor-pointer"
                    aria-label={s.dismiss}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Shared AI Rabbi Compact Glass Strip */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-sky-300/18 bg-[linear-gradient(90deg,rgba(14,34,82,0.72)_0%,rgba(8,21,54,0.78)_100%)] px-3 py-2 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${
                room.isRabbiSpeaking
                  ? 'border-sky-300 bg-sky-400/25 shadow-[0_0_18px_rgba(56,189,248,0.45)]'
                  : isRabbiLive
                    ? 'border-sky-300/55 bg-sky-500/15'
                    : 'border-sky-200/20 bg-white/[0.06]'
              }`}
            >
              <Sparkles
                className={`h-4 w-4 ${isRabbiLive ? 'text-sky-200' : 'text-sky-200/55'}`}
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <span>{s.aiRabbi}</span>
                <span className="text-sky-200/35" aria-hidden="true">·</span>
                <span
                  className={`text-[11px] font-normal ${
                    room.rabbi.status === 'error'
                      ? 'text-rose-200'
                      : isRabbiLive
                        ? 'text-emerald-300'
                        : room.rabbi.status === 'connecting'
                          ? 'text-amber-200'
                          : 'text-sky-200/70'
                  }`}
                >
                  {room.rabbi.status === 'connected'
                    ? s.connected
                    : room.rabbi.status === 'connecting'
                      ? s.connecting
                      : room.rabbi.status === 'rotating'
                        ? s.reconnecting
                        : room.rabbi.status === 'error'
                          ? s.errorState
                          : s.disconnected}
                </span>
              </div>
              <p
                data-testid="chavruta-room-rabbi-subtitle"
                className={`truncate text-[10.5px] ${
                  room.rabbi.status === 'error' ? 'text-rose-200/90' : 'text-sky-100/70'
                }`}
              >
                {rabbiSubtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isRabbiLive && (hasFloor || room.isModerator) && (
              <button
                type="button"
                onClick={() => void room.toggleSpeakToRabbi()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  room.isSpeakingToRabbi
                    ? 'border-sky-200 bg-sky-500/35 text-white shadow-[0_0_14px_rgba(56,189,248,0.4)]'
                    : 'border-sky-200/25 bg-white/[0.08] text-sky-50 hover:bg-white/[0.15]'
                }`}
              >
                {room.isSpeakingToRabbi ? (
                  <Mic className="h-3.5 w-3.5 text-sky-100" aria-hidden="true" />
                ) : (
                  <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{room.isSpeakingToRabbi ? s.rabbiListening : s.rabbiSpeak}</span>
              </button>
            )}
            {room.isRabbiSpeaking && (room.isModerator || hasFloor) && (
              <button
                type="button"
                onClick={room.interruptRabbi}
                title={s.rabbiInterrupt}
                aria-label={s.rabbiInterrupt}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-300/40 bg-white/[0.1] text-sky-100 hover:bg-white/[0.18] cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              </button>
            )}
            {room.isModerator && (
              <button
                type="button"
                data-testid="chavruta-room-gemini-settings-btn"
                onClick={() => setShowGeminiSettings(true)}
                title={s.geminiApiKeySettings}
                aria-label={s.geminiApiKeySettings}
                className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  isRabbiMissingKey
                    ? 'border-amber-300/70 bg-amber-400/20 text-amber-100 hover:bg-amber-400/30'
                    : 'border-sky-200/20 bg-white/[0.08] text-sky-100/90 hover:bg-white/[0.15]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {isRabbiMissingKey && <span>{s.settings}</span>}
              </button>
            )}
            {room.isModerator && (
              <button
                type="button"
                data-testid="chavruta-room-rabbi-toggle-btn"
                onClick={() => {
                  if (isRabbiActive) {
                    room.stopRabbi();
                  } else {
                    startRabbiWithBestKey();
                  }
                }}
                className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  isRabbiActive
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                    : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                }`}
              >
                <span>
                  {isRabbiActive
                    ? s.rabbiStop
                    : room.rabbi.status === 'error'
                      ? s.rabbiRetry
                      : s.rabbiStart}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Visual Explanation Offer Bar */}
        {room.visualOffer && (
          <div
            data-testid="chavruta-room-visual-offer-bar"
            role="region"
            aria-label={s.visualOfferTitle}
            className="shrink-0 flex items-center justify-between gap-2 border-b border-sky-300/25 bg-[#0e265a]/85 px-3 py-1.5 text-[11px] text-sky-50 backdrop-blur-md"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-300" />
              <span className="truncate font-medium">
                {s.visualOfferTitle} · {getVisualKindLabel(room.visualOffer.kind, activeLang)}: &ldquo;{room.visualOffer.topic}&rdquo;
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                data-testid="chavruta-room-visual-offer-accept"
                onClick={() => void room.acceptVisualOffer()}
                className="inline-flex h-7 items-center rounded-full border border-sky-300/60 bg-sky-500/30 px-2.5 text-[10.5px] font-semibold text-white hover:bg-sky-500/45 cursor-pointer whitespace-nowrap"
              >
                {s.visualOfferShow}
              </button>
              <button
                type="button"
                data-testid="chavruta-room-visual-offer-dismiss"
                onClick={room.dismissVisualOffer}
                aria-label={s.visualOfferDismiss}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/15 text-sky-100/80 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Main Body: Video Grid + Optional Side Panel (Participants / Chat) */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row overflow-hidden">
          {/* Video Grid */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-2.5">
            {isRabbiActive && (
              <div
                data-testid="chavruta-room-rabbi-avatar"
                className={`relative mx-auto w-full overflow-hidden rounded-2xl border bg-[#050d24] backdrop-blur-md ${
                  room.isRabbiSpeaking
                    ? 'border-sky-300 shadow-[0_0_28px_rgba(56,189,248,0.28)]'
                    : 'border-sky-300/35'
                } ${layoutMode === 'spotlight' ? 'max-w-md h-44 sm:h-56' : 'max-w-xs h-36 sm:h-44'}`}
              >
                <RabbiAvatarStage
                  state={room.rabbi.expression}
                  audioLevel={0}
                  subscribeAudioLevel={room.subscribeRabbiAudioLevel}
                  subscribeBargeIn={room.subscribeRabbiBargeIn}
                  frameRef={rabbiAvatarSync.frameRef}
                  avatarDriver={rabbiAvatarSync}
                  isLive={isRabbiLive}
                  compact
                  fillHeight
                  hideExpandButton
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-[#030918]/92 via-[#030918]/55 to-transparent px-3 py-1.5 text-[11px]">
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-white">
                    <Sparkles className="h-3 w-3 shrink-0 text-sky-300" aria-hidden="true" />
                    <span className="truncate">{s.aiRabbi}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-sky-100/85">
                    {room.rabbi.status === 'connecting'
                      ? s.connecting
                      : room.rabbi.floorParticipantName
                        ? s.rabbiFloorTakenBy(room.rabbi.floorParticipantName)
                        : rabbiMeta.labelHe}
                  </span>
                </div>
              </div>
            )}

            {room.activeScreenSharer ? (
              <div
                data-testid="chavruta-screen-share-stage"
                className="flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/35 bg-sky-950/45 px-3 py-1.5 text-[11px] text-sky-100 backdrop-blur-md">
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
                    <MonitorUp className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <span className="truncate">
                      {s.screenShareActive(room.activeScreenSharer.name)}
                    </span>
                    {room.screenShareMode !== 'none' && room.activeScreenSharer.id === room.selfId && (
                      <span className="rounded-full bg-sky-400/20 px-2 py-0.5 text-[9.5px] uppercase tracking-wide text-sky-100">
                        {room.screenShareMode === 'livekit' ? s.viaLiveKit : s.viaWebRtc}
                      </span>
                    )}
                  </span>
                  {room.activeScreenSharer.id === room.selfId && (
                    <button
                      type="button"
                      onClick={() => void room.stopScreenShare()}
                      className="inline-flex h-6 items-center gap-1 rounded-full border border-rose-400/50 bg-rose-500/25 px-2.5 text-[10.5px] font-semibold text-rose-100 hover:bg-rose-500/40 cursor-pointer whitespace-nowrap"
                    >
                      <MonitorOff className="h-3 w-3" />
                      <span>{s.stopScreenShare}</span>
                    </button>
                  )}
                </div>
                <div className="w-full max-w-5xl mx-auto">
                  <RoomVideoTile
                    participant={room.activeScreenSharer}
                    isSelf={room.activeScreenSharer.id === room.selfId}
                    isActiveSpeaker={room.activeSpeakerIds.has(room.activeScreenSharer.id)}
                    lang={activeLang}
                    videoStream={
                      room.activeScreenSharer.id === room.selfId ? room.localScreenStream : null
                    }
                    videoTrack={room.remoteScreenShares.get(room.activeScreenSharer.id)}
                    livekitTrack={
                      room.activeScreenSharer.id === room.selfId
                        ? null
                        : room.remoteLiveKitScreenTracks.get(room.activeScreenSharer.id)
                    }
                    isScreenShare
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {room.participants.map((p) => {
                    const selfTile = p.id === room.selfId;
                    return (
                      <RoomVideoTile
                        key={p.id}
                        participant={p}
                        isSelf={selfTile}
                        isActiveSpeaker={room.activeSpeakerIds.has(p.id)}
                        lang={activeLang}
                        videoStream={selfTile ? room.localVideoStream : null}
                        videoTrack={selfTile ? null : room.remoteVideoTracks.get(p.id)}
                        livekitTrack={
                          selfTile
                            ? room.localLiveKitVideoTrack
                            : room.remoteLiveKitVideoTracks.get(p.id)
                        }
                        compact
                        onClick={room.isModerator ? () => room.hostSetSpotlight(p.id) : undefined}
                      />
                    );
                  })}
                </div>
              </div>
            ) : layoutMode === 'spotlight' && spotlightParticipant ? (
              <div className="flex h-full flex-col gap-2.5">
                <div className="w-full max-w-3xl mx-auto">
                  <RoomVideoTile
                    participant={spotlightParticipant}
                    isSelf={spotlightParticipant.id === room.selfId}
                    isActiveSpeaker={room.activeSpeakerIds.has(spotlightParticipant.id)}
                    lang={activeLang}
                    videoStream={
                      spotlightParticipant.id === room.selfId ? room.localVideoStream : null
                    }
                    videoTrack={
                      spotlightParticipant.id === room.selfId
                        ? null
                        : room.remoteVideoTracks.get(spotlightParticipant.id)
                    }
                    livekitTrack={
                      spotlightParticipant.id === room.selfId
                        ? room.localLiveKitVideoTrack
                        : room.remoteLiveKitVideoTracks.get(spotlightParticipant.id)
                    }
                    onClick={
                      room.isModerator
                        ? () => room.hostSetSpotlight(spotlightParticipant.id)
                        : undefined
                    }
                  />
                </div>
                {room.participants.length > 1 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {room.participants
                      .filter((p) => p.id !== spotlightParticipant.id)
                      .map((p) => {
                        const selfTile = p.id === room.selfId;
                        return (
                          <RoomVideoTile
                            key={p.id}
                            participant={p}
                            isSelf={selfTile}
                            isActiveSpeaker={room.activeSpeakerIds.has(p.id)}
                            lang={activeLang}
                            videoStream={selfTile ? room.localVideoStream : null}
                            videoTrack={selfTile ? null : room.remoteVideoTracks.get(p.id)}
                            livekitTrack={
                              selfTile
                                ? room.localLiveKitVideoTrack
                                : room.remoteLiveKitVideoTracks.get(p.id)
                            }
                            compact
                            onClick={
                              room.isModerator ? () => room.hostSetSpotlight(p.id) : undefined
                            }
                          />
                        );
                      })}
                  </div>
                )}
              </div>
            ) : (
              <div
                className={`grid gap-2.5 ${
                  room.participants.length <= 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : room.participants.length <= 6
                      ? 'grid-cols-2 md:grid-cols-3'
                      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
                }`}
              >
                {room.participants.map((p) => {
                  const selfTile = p.id === room.selfId;
                  return (
                    <RoomVideoTile
                      key={p.id}
                      participant={p}
                      isSelf={selfTile}
                      isActiveSpeaker={room.activeSpeakerIds.has(p.id)}
                      lang={activeLang}
                      videoStream={selfTile ? room.localVideoStream : null}
                      videoTrack={selfTile ? null : room.remoteVideoTracks.get(p.id)}
                      livekitTrack={
                        selfTile
                          ? room.localLiveKitVideoTrack
                          : room.remoteLiveKitVideoTracks.get(p.id)
                      }
                      compact={room.participants.length > 4}
                      onClick={room.isModerator ? () => room.hostSetSpotlight(p.id) : undefined}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Glass Side Drawer: Participants or Chat */}
          {sideTab !== 'none' && (
            <aside className="flex h-[240px] lg:h-auto lg:w-[292px] shrink-0 flex-col border-t lg:border-t-0 lg:border-s border-sky-300/20 bg-[#08193d]/70 backdrop-blur-xl">
              <div className="flex shrink-0 items-center border-b border-sky-300/18 px-2 py-1.5 gap-1">
                <button
                  type="button"
                  onClick={() => setSideTab('chat')}
                  className={`flex-1 h-8 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                    sideTab === 'chat'
                      ? 'bg-sky-500/28 border border-sky-300/40 text-white'
                      : 'text-sky-100/70 hover:text-white'
                  }`}
                >
                  {s.chatTab}
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('participants')}
                  className={`flex-1 h-8 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer transition-colors ${
                    sideTab === 'participants'
                      ? 'bg-sky-500/28 border border-sky-300/40 text-white'
                      : 'text-sky-100/70 hover:text-white'
                  }`}
                >
                  {s.participantsTab} ({room.participants.length})
                </button>
              </div>

              {sideTab === 'participants' ? (
                <div className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-2">
                  <div
                    data-testid="chavruta-room-invite-card"
                    className="rounded-xl border border-sky-300/25 bg-[#06122c]/70 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold text-sky-100">
                      <span className="inline-flex items-center gap-1">
                        <Link2 className="h-3 w-3 text-sky-300" aria-hidden="true" />
                        <span>{s.inviteCardTitle}</span>
                      </span>
                      <span className="font-mono text-[10px] text-sky-200/75">
                        {room.roomMeta.inviteCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={buildRoomInviteUrl(room.roomMeta.inviteCode)}
                        onFocus={(e) => e.currentTarget.select()}
                        aria-label={s.inviteCardTitle}
                        className="h-7 min-w-0 flex-1 rounded-lg border border-sky-200/20 bg-[#040c1f] px-2 font-mono text-[10px] text-sky-50/90 focus:border-sky-300/60 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink()}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-sky-300/45 bg-sky-500/25 px-2 text-[10px] font-semibold text-white hover:bg-sky-500/35 cursor-pointer whitespace-nowrap"
                      >
                        {copiedInvite === 'link' ? (
                          <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{copiedInvite === 'link' ? s.linkCopied : s.inviteLink}</span>
                      </button>
                    </div>
                  </div>

                  {raisedHands.length > 0 && (
                    <div className="space-y-1 border-b border-sky-200/15 pb-2">
                      <div className="px-1 text-[10.5px] font-semibold text-amber-300">
                        {s.raisedHandsQueue} ({raisedHands.length})
                      </div>
                      {raisedHands.map((p) => (
                        <div
                          key={`hand-${p.id}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-amber-300/25 bg-amber-400/10 px-2 py-1.5 text-[11px]"
                        >
                          <span className="truncate font-medium text-amber-100">{p.name}</span>
                          {room.isModerator && (
                            <button
                              type="button"
                              onClick={() => room.hostGrantFloor(p.id)}
                              className="shrink-0 rounded-md bg-amber-400/25 px-2 py-1 text-[10px] font-semibold text-amber-100 hover:bg-amber-400/40 cursor-pointer"
                            >
                              {s.grantFloor}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <ul className="space-y-1">
                    {room.participants.map((p) => {
                      const isSelf = p.id === room.selfId;
                      return (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-white/[0.06] text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            {p.role === 'host' && (
                              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-label={s.hostRole} />
                            )}
                            {p.role === 'cohost' && (
                              <Shield className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-label={s.cohostRole} />
                            )}
                            <span className="truncate text-white/95">
                              {p.name}
                              {isSelf ? ` (${s.you})` : ''}
                            </span>
                            {p.muted ? (
                              <MicOff className="h-3 w-3 shrink-0 text-rose-300/85" aria-hidden="true" />
                            ) : (
                              <Mic className="h-3 w-3 shrink-0 text-emerald-300" aria-hidden="true" />
                            )}
                          </div>

                          {room.isModerator && !isSelf && p.role !== 'host' && (
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => room.hostGrantFloor(p.hasRabbiFloor ? null : p.id)}
                                title={p.hasRabbiFloor ? s.releaseFloor : s.grantFloor}
                                aria-label={p.hasRabbiFloor ? s.releaseFloor : s.grantFloor}
                                className={`flex h-7 w-7 items-center justify-center rounded-md cursor-pointer ${
                                  p.hasRabbiFloor
                                    ? 'bg-sky-500/30 text-sky-100'
                                    : 'text-sky-100/70 hover:bg-white/10'
                                }`}
                              >
                                <Sparkles className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => room.hostMuteParticipant(p.id)}
                                title={s.muteParticipant}
                                aria-label={s.muteParticipant}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-sky-100/70 hover:bg-white/10 cursor-pointer"
                              >
                                <VolumeX className="h-3 w-3" />
                              </button>
                              {room.isHost && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    room.hostSetRole(
                                      p.id,
                                      p.role === 'cohost' ? 'participant' : 'cohost'
                                    )
                                  }
                                  title={p.role === 'cohost' ? s.demoteCohost : s.promoteCohost}
                                  aria-label={p.role === 'cohost' ? s.demoteCohost : s.promoteCohost}
                                  className="flex h-7 w-7 items-center justify-center rounded-md text-sky-200/85 hover:bg-white/10 cursor-pointer"
                                >
                                  <Shield className="h-3 w-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => room.hostRemoveParticipant(p.id)}
                                title={s.removeParticipant}
                                aria-label={s.removeParticipant}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-rose-300/85 hover:bg-rose-500/20 cursor-pointer"
                              >
                                <UserMinus className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <>
                  <div className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-2 text-[11.5px]">
                    {room.chat.length === 0 ? (
                      <p className="py-8 text-center text-[11px] text-sky-100/50">
                        {s.emptyChat}
                      </p>
                    ) : (
                      room.chat.map((msg) => {
                        if (msg.kind === 'system') {
                          return (
                            <div
                              key={msg.id}
                              className="text-center text-[10px] text-sky-200/55"
                            >
                              {msg.text}
                            </div>
                          );
                        }
                        const isRabbiMsg = msg.kind === 'rabbi_transcript';
                        const isRabbiQ = msg.kind === 'rabbi_question';
                        return (
                          <div
                            key={msg.id}
                            className={`rounded-xl px-2.5 py-1.5 backdrop-blur-sm ${
                              isRabbiMsg
                                ? 'bg-sky-500/18 border border-sky-300/30'
                                : isRabbiQ
                                  ? 'bg-indigo-500/20 border border-indigo-300/30'
                                  : 'bg-white/[0.07] border border-white/10'
                            }`}
                          >
                            <div className="mb-0.5 flex items-center justify-between gap-2 text-[10px] text-sky-100/70">
                              <span className="font-semibold text-sky-50">
                                {msg.senderName}
                                {isRabbiQ
                                  ? ` · ${s.rabbiQuestionBadge}`
                                  : isRabbiMsg
                                    ? ` · ${s.rabbiReplyBadge}`
                                    : ''}
                              </span>
                            </div>
                            <p dir="auto" className="whitespace-pre-wrap break-words text-white/95">
                              {msg.text}
                            </p>
                          </div>
                        );
                      })
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <form
                    onSubmit={handleSendChatOrQuestion}
                    className="shrink-0 space-y-1.5 border-t border-sky-300/18 p-2"
                  >
                    <div className="flex items-center gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setChatTarget('room')}
                        className={`rounded-full px-2.5 py-0.5 font-semibold cursor-pointer ${
                          chatTarget === 'room'
                            ? 'bg-sky-500/30 text-white'
                            : 'text-sky-100/60 hover:text-white'
                        }`}
                      >
                        {s.chatTargetRoom}
                      </button>
                      <button
                        type="button"
                        onClick={() => setChatTarget('rabbi')}
                        className={`rounded-full px-2.5 py-0.5 font-semibold cursor-pointer ${
                          chatTarget === 'rabbi'
                            ? 'bg-sky-500/30 text-white'
                            : 'text-sky-100/60 hover:text-white'
                        }`}
                      >
                        {s.chatTargetRabbi}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={chatDraft}
                        onChange={(e) => setChatDraft(e.target.value)}
                        placeholder={
                          chatTarget === 'rabbi' ? s.askRabbiPlaceholder : s.chatPlaceholder
                        }
                        className="h-9 min-w-0 flex-1 rounded-full border border-sky-200/20 bg-[#040d23]/80 px-3 text-xs text-white placeholder:text-sky-100/40 focus:border-sky-300/65 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!chatDraft.trim()}
                        aria-label={s.send}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-300/45 bg-sky-500/30 text-white hover:bg-sky-400/45 disabled:opacity-40 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </form>
                </>
              )}
            </aside>
          )}
        </div>

        {/* Premium Glassmorphism Control Deck + Bottom Connection Status Bar */}
        <footer className="relative z-20 shrink-0 border-t border-sky-400/30 bg-[linear-gradient(180deg,rgba(15,38,94,0.78)_0%,rgba(6,17,44,0.92)_100%)] backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(147,197,253,0.35),0_-10px_30px_rgba(3,10,30,0.45)] pb-[env(safe-area-inset-bottom)]">
          {/* Glowing bottom rim highlight matching reference design */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/80 to-transparent"
          />

          {/* Circular Glass Control Deck */}
          <div className="flex flex-wrap items-start justify-center gap-x-2 gap-y-2.5 px-2.5 pt-3 pb-2.5 sm:gap-x-3 sm:px-4">
            <DockCircleButton
              icon={room.isCameraOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5 text-rose-200" />}
              label={s.camera}
              active={room.isCameraOn}
              onClick={() => void room.toggleCamera()}
              ariaPressed={room.isCameraOn}
              title={room.isCameraOn ? s.cameraOn : s.cameraOff}
              subChevron
              onChevronClick={(e) => {
                e.stopPropagation();
                openDeviceSettingsModal();
              }}
              chevronAriaLabel={s.cameraDevice}
            />

            <DockCircleButton
              icon={room.isMicOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5 text-rose-200" />}
              label={s.mic}
              active={room.isMicOn}
              onClick={() => void room.toggleMic()}
              ariaPressed={room.isMicOn}
              title={room.isMicOn ? s.micOn : s.micOff}
              subChevron
              onChevronClick={(e) => {
                e.stopPropagation();
                openDeviceSettingsModal();
              }}
              chevronAriaLabel={s.micDevice}
            />

            <DockCircleButton
              dataTestId="chavruta-room-screen-share-btn"
              icon={room.isScreenSharing ? <MonitorOff className="h-5 w-5" /> : <MonitorUp className="h-5 w-5" />}
              label={room.isScreenSharing ? s.stopScreenShare : s.shareScreen}
              active={room.isScreenSharing}
              disabled={!room.isScreenSharing && !room.canShareScreen}
              ariaPressed={room.isScreenSharing}
              title={
                room.isScreenSharing
                  ? s.stopScreenShare
                  : !room.canShareScreen
                    ? s.errHostBlockedScreenShare
                    : s.shareScreen
              }
              onClick={() => void room.toggleScreenShare()}
            />

            <DockCircleButton
              icon={<Users className="h-5 w-5" />}
              label={s.participants}
              active={sideTab === 'participants'}
              badge={room.participants.length}
              onClick={() => setSideTab((t) => (t === 'participants' ? 'none' : 'participants'))}
            />

            <DockCircleButton
              icon={<MessageSquareText className="h-5 w-5" />}
              label={s.chat}
              active={sideTab === 'chat'}
              onClick={() => setSideTab((t) => (t === 'chat' ? 'none' : 'chat'))}
            />

            <DockCircleButton
              dataTestId="chavruta-room-daf-sync-toggle"
              icon={<Crosshair className="h-5 w-5" />}
              label={s.whiteboard}
              active={dafSyncEnabled}
              ariaPressed={dafSyncEnabled}
              title={dafSyncEnabled ? s.dafSyncOn : s.dafSyncOff}
              onClick={() => {
                setDafSyncEnabled((prev) => {
                  const next = !prev;
                  saveDafSyncEnabled(next);
                  return next;
                });
              }}
            />

            <DockCircleButton
              icon={<Bot className="h-5 w-5" />}
              label={s.aiRabbi}
              active={isRabbiActive}
              ariaPressed={isRabbiActive}
              title={s.rabbiSharedTitle}
              onClick={() => {
                if (room.isModerator) {
                  if (isRabbiActive) {
                    room.stopRabbi();
                  } else {
                    startRabbiWithBestKey();
                  }
                } else {
                  setSideTab('chat');
                  setChatTarget('rabbi');
                }
              }}
            />

            <DockCircleButton
              icon={<Hand className="h-5 w-5" />}
              label={s.raiseHand}
              active={Boolean(room.selfParticipant?.handRaisedAt)}
              ariaPressed={Boolean(room.selfParticipant?.handRaisedAt)}
              title={room.selfParticipant?.handRaisedAt ? s.lowerHand : s.raiseHand}
              onClick={room.toggleHandRaise}
            />

            <DockCircleButton
              dataTestId="chavruta-room-context-btn"
              icon={<FileText className="h-5 w-5" />}
              label={s.sources}
              active={showContextDrawer || room.attachedContexts.length > 0}
              ariaPressed={showContextDrawer}
              badge={room.attachedContexts.length > 0 ? room.attachedContexts.length : null}
              onClick={() => setShowContextDrawer(true)}
            />

            <DockCircleButton
              dataTestId="chavruta-room-visual-btn"
              icon={<ImageIcon className="h-5 w-5" />}
              label={s.visualStudio}
              active={room.visualOpen || room.visualHistory.length > 0}
              ariaPressed={room.visualOpen}
              badge={room.visualHistory.length > 0 ? room.visualHistory.length : null}
              onClick={() => room.openVisualStudio()}
            />

            <DockCircleButton
              icon={
                copiedInvite === 'link' ? (
                  <Check className="h-5 w-5 text-emerald-200" />
                ) : (
                  <Link2 className="h-5 w-5" />
                )
              }
              label={copiedInvite === 'link' ? s.linkCopied : s.inviteLink}
              active={copiedInvite === 'link'}
              title={s.copyInviteLink}
              onClick={() => void handleCopyInviteLink()}
            />

            <DockCircleButton
              dataTestId="chavruta-room-settings-btn"
              icon={<Settings className="h-5 w-5" />}
              label={s.settings}
              active={showDeviceSettings}
              ariaHasPopup="dialog"
              onClick={openDeviceSettingsModal}
            />

            {room.isModerator && (
              <div ref={hostMenuRef} className="relative">
                <DockCircleButton
                  dataTestId="chavruta-host-menu-btn"
                  icon={<SlidersHorizontal className="h-5 w-5" />}
                  label={s.hostControls}
                  active={showHostMenu}
                  ariaHasPopup="menu"
                  ariaExpanded={showHostMenu}
                  onClick={() => setShowHostMenu((v) => !v)}
                />
                {showHostMenu && (
                  <div
                    role="menu"
                    data-testid="chavruta-host-menu"
                    aria-label={s.hostControls}
                    className={`absolute bottom-full ${isRtl ? 'left-0' : 'right-0'} mb-2.5 z-[450] w-64 max-w-[calc(100vw-24px)] rounded-2xl border border-sky-300/40 bg-[#081a42]/95 p-2.5 shadow-[0_18px_48px_rgba(0,0,0,0.72)] backdrop-blur-2xl space-y-1.5 text-[11.5px]`}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        room.hostMuteAll();
                        setShowHostMenu(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-white hover:bg-white/10 cursor-pointer"
                    >
                      <VolumeX className="h-4 w-4 text-rose-300 shrink-0" />
                      <span>{s.muteAll}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        room.hostUpdateSettings({ isLocked: !room.settings.isLocked })
                      }
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-white hover:bg-white/10 cursor-pointer"
                    >
                      {room.settings.isLocked ? (
                        <Unlock className="h-4 w-4 text-emerald-300 shrink-0" />
                      ) : (
                        <Lock className="h-4 w-4 text-amber-300 shrink-0" />
                      )}
                      <span>{room.settings.isLocked ? s.unlockRoom : s.lockRoom}</span>
                    </button>
                    <label className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 hover:bg-white/[0.06] cursor-pointer">
                      <span>{s.allowSelfUnmuteLabel}</span>
                      <input
                        type="checkbox"
                        checked={room.settings.allowSelfUnmute}
                        onChange={(e) =>
                          room.hostUpdateSettings({ allowSelfUnmute: e.target.checked })
                        }
                        className="accent-sky-400"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 hover:bg-white/[0.06] cursor-pointer">
                      <span>{s.allowAskRabbiLabel}</span>
                      <input
                        type="checkbox"
                        checked={room.settings.allowParticipantAskRabbi}
                        onChange={(e) =>
                          room.hostUpdateSettings({ allowParticipantAskRabbi: e.target.checked })
                        }
                        className="accent-sky-400"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 hover:bg-white/[0.06] cursor-pointer">
                      <span>{s.allowScreenShareLabel}</span>
                      <input
                        type="checkbox"
                        data-testid="chavruta-host-screen-share-toggle"
                        checked={room.settings.allowParticipantScreenShare !== false}
                        onChange={(e) =>
                          room.hostUpdateSettings({
                            allowParticipantScreenShare: e.target.checked,
                          })
                        }
                        className="accent-sky-400"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            <DockCircleButton
              dataTestId="chavruta-room-leave-btn"
              icon={<PhoneOff className="h-5 w-5" />}
              label={s.leave}
              danger
              onClick={() => {
                setIsFullscreen(false);
                onFullWidthChange?.(false);
                void room.leaveRoom();
              }}
            />
          </div>

          {/* Bottom Quality / Security / LiveKit Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sky-200/12 bg-[#040e27]/65 px-3.5 py-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`inline-flex items-center gap-1.5 font-medium ${qualityColor}`}>
                <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                  {[1, 2, 3, 4].map((bar) => (
                    <span
                      key={bar}
                      style={{ height: `${bar * 25}%` }}
                      className={`w-[3px] rounded-sm ${
                        bar <= qualityBarsActive ? 'bg-current' : 'bg-white/20'
                      }`}
                    />
                  ))}
                </span>
                <Signal className="sr-only" aria-hidden="true" />
                <span>{qualityLabel}</span>
              </span>
              <span className="hidden sm:inline text-sky-200/25" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1.5 text-sky-100/80">
                <ShieldCheck
                  className={`h-3.5 w-3.5 ${isSecureContext ? 'text-sky-300' : 'text-amber-300'}`}
                  aria-hidden="true"
                />
                <span>{isSecureContext ? s.secureConnection : s.insecureConnection}</span>
              </span>
            </div>

            <div
              data-testid="chavruta-room-livekit-badge"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                livekitBadgeState === 'connected'
                  ? 'border-indigo-400/50 bg-indigo-500/25 text-indigo-100 shadow-[0_0_12px_rgba(99,102,241,0.3)]'
                  : livekitBadgeState === 'connecting'
                    ? 'border-amber-300/45 bg-amber-500/20 text-amber-100'
                    : 'border-sky-200/20 bg-white/[0.06] text-sky-100/65'
              }`}
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded-full ${
                  livekitBadgeState === 'connected'
                    ? 'bg-violet-500 text-white'
                    : livekitBadgeState === 'connecting'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/15 text-sky-100/80'
                }`}
              >
                <Zap className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              </span>
              <span>
                {livekitBadgeState === 'connected'
                  ? s.livekitConnected
                  : livekitBadgeState === 'connecting'
                    ? s.livekitConnecting
                    : s.livekitUnavailable}
              </span>
            </div>
          </div>
        </footer>

        {/* Audio / Video Device Settings Dialog */}
        {showDeviceSettings && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={s.deviceSettings}
            className="fixed inset-0 z-[460] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => setShowDeviceSettings(false)}
          >
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-sky-300/35 bg-[#07183c]/95 text-white shadow-2xl backdrop-blur-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-sky-200/15 bg-[#0b204d]/75 px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Settings className="h-4 w-4 text-sky-300" aria-hidden="true" />
                  <span>{s.deviceSettings}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDeviceSettings(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-200/20 text-sky-100 hover:bg-white/10 cursor-pointer"
                  aria-label={s.close}
                >
                  <X className="h-4 w-4" />
                </button>
              </header>
              <div className="space-y-4 overflow-y-auto p-4 text-xs">
                <label className="block space-y-1.5">
                  <span className="font-medium text-sky-100">{s.cameraDevice}</span>
                  <select
                    value={room.selectedVideoInputId}
                    onChange={(e) => void room.selectVideoDevice(e.target.value)}
                    className="h-10 w-full rounded-xl border border-sky-200/25 bg-[#040d23] px-3 text-xs text-white focus:border-sky-300/70 focus:outline-none"
                  >
                    <option value="">{s.defaultDevice}</option>
                    {room.availableVideoInputs.map((dev, idx) => (
                      <option key={dev.deviceId || `cam-${idx}`} value={dev.deviceId}>
                        {dev.label || `${s.camera} ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="font-medium text-sky-100">{s.micDevice}</span>
                  <select
                    value={room.selectedAudioInputId}
                    onChange={(e) => void room.selectAudioDevice(e.target.value)}
                    className="h-10 w-full rounded-xl border border-sky-200/25 bg-[#040d23] px-3 text-xs text-white focus:border-sky-300/70 focus:outline-none"
                  >
                    <option value="">{s.defaultDevice}</option>
                    {room.availableAudioInputs.map((dev, idx) => (
                      <option key={dev.deviceId || `mic-${idx}`} value={dev.deviceId}>
                        {dev.label || `${s.mic} ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sky-200/15">
                  <button
                    type="button"
                    onClick={() => void room.refreshMediaDevices()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-sky-200/25 bg-white/[0.07] px-3 text-xs text-sky-50 hover:bg-white/[0.15] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{s.refreshDevices}</span>
                  </button>
                  {room.isModerator && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeviceSettings(false);
                        setShowGeminiSettings(true);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-sky-300/45 bg-sky-500/25 px-3 text-xs font-semibold text-white hover:bg-sky-500/35 cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>{s.aiSettings}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Gemini API Key Settings Dialog */}
        {showGeminiSettings && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={s.geminiApiKeySettings}
            className="fixed inset-0 z-[460] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setShowGeminiSettings(false)}
          >
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-sky-300/35 bg-[#07183c]/95 text-white shadow-2xl backdrop-blur-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-sky-200/15 bg-[#0b204d]/75 px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <KeyRound className="h-4 w-4 text-sky-300" aria-hidden="true" />
                  <span>{s.geminiApiKeySettings}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGeminiSettings(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-200/20 text-sky-100 hover:bg-white/10 cursor-pointer"
                  aria-label={s.close}
                >
                  <X className="h-4 w-4" />
                </button>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
                <GeminiSettingsSection isDark />
              </div>
              <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-sky-200/15 bg-[#0b204d]/75 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setShowGeminiSettings(false)}
                  className="h-9 rounded-full border border-sky-200/25 px-4 text-xs text-sky-100 hover:bg-white/10 cursor-pointer"
                >
                  {s.close}
                </button>
                {room.isModerator && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowGeminiSettings(false);
                      startRabbiWithBestKey();
                    }}
                    className="h-9 rounded-full border border-emerald-400/50 bg-emerald-500/25 px-4 text-xs font-semibold text-emerald-50 hover:bg-emerald-500/35 cursor-pointer"
                  >
                    {s.rabbiStart}
                  </button>
                )}
              </footer>
            </div>
          </div>
        )}

        <ChavrutaContextDrawer
          open={showContextDrawer}
          onClose={() => setShowContextDrawer(false)}
          lang={activeLang}
          folioLabel={passageContext.folioLabel}
          topicContext={formatPassageContextText(passageContext)}
          sources={room.attachedContexts}
          isRoomMode
          readOnly={!room.isModerator}
          onAddSource={(source) => ({ ok: room.attachContext(source) })}
          onToggleSource={room.toggleContext}
          onRemoveSource={room.removeContext}
        />

        <ChavrutaVisualStudio
          open={room.visualOpen}
          onClose={room.closeVisualStudio}
          lang={activeLang}
          folioLabel={passageContext.folioLabel}
          history={room.visualHistory}
          activeArtifact={room.activeVisual}
          loading={room.visualLoading}
          errorMessage={room.visualError}
          readOnly={!room.isModerator}
          onSelectArtifact={room.selectVisualArtifact}
          onGenerate={(kind, prompt, topic) => {
            void room.generateVisual(kind, prompt, topic);
          }}
        />
      </section>
    );
  }

  // =========================================================================
  // VIEW 2: LOBBY / CREATE / PRE-JOIN (Glassmorphism Theme)
  // =========================================================================
  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="chavruta-group-room-lobby"
      aria-label={s.studyRoomTitle}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-3xl border border-sky-400/30 bg-[radial-gradient(125%_110%_at_50%_0%,#133275_0%,#081739_48%,#040a1a_100%)] text-white shadow-[0_24px_60px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(147,197,253,0.3)]"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-sky-300/20 bg-[#0b1f4d]/65 px-4 py-3 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2.5">
          {subMode !== 'browse' && (
            <button
              type="button"
              onClick={() => {
                setLobbyError(null);
                setPendingTargetCode(null);
                setSubMode('browse');
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-sky-200/25 bg-white/[0.08] text-white hover:bg-white/[0.15] cursor-pointer"
              aria-label={s.back}
            >
              <ArrowLeft className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-white">
              {subMode === 'create'
                ? s.createRoom
                : subMode === 'prejoin'
                  ? s.joinRoom
                  : s.studyRoomTitle}
            </h2>
            <p className="truncate text-[11px] text-sky-100/70">
              {s.studyRoomsSubtitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            stopPrejoinPreview();
            onClose();
          }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-200/25 bg-white/[0.08] text-sky-100 hover:bg-white/[0.15] cursor-pointer"
          aria-label={s.close}
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
        {!roomWsSupported && (
          <div
            role="status"
            data-testid="chavruta-room-ws-warning"
            className="rounded-xl border border-amber-300/40 bg-amber-950/45 px-3 py-2 text-xs text-amber-100"
          >
            {s.wsNotConfiguredWarning}
          </div>
        )}
        {lobbyError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-400/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-100"
          >
            {lobbyError}
          </div>
        )}

        {subMode === 'browse' && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLobbyError(null);
                  setSubMode('create');
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-gradient-to-b from-sky-400 to-blue-600 px-5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(56,189,248,0.4)] hover:from-sky-300 hover:to-blue-500 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{s.createNewRoom}</span>
              </button>
              <button
                type="button"
                onClick={() => void fetchPublicRooms()}
                disabled={loadingRooms}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-sky-200/25 bg-white/[0.08] px-4 text-xs font-medium text-sky-50 hover:bg-white/[0.15] whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                <span>{s.refresh}</span>
              </button>
            </div>

            {/* Join by Invite Code or Full Invite Link */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const norm = extractInviteCodeFromInput(inviteInput);
                if (!norm) {
                  setLobbyError(s.invalidInviteCode);
                  return;
                }
                setInviteInput(norm);
                setPendingTargetCode(norm);
                setLobbyError(null);
                setSubMode('prejoin');
              }}
              className="flex flex-col sm:flex-row gap-2 border-y border-sky-300/15 py-3"
            >
              <input
                type="text"
                data-testid="chavruta-room-invite-input"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder={s.inviteInputPlaceholder}
                className="h-10 min-w-0 flex-1 rounded-full border border-sky-200/25 bg-[#040d23]/80 px-4 font-mono text-xs tracking-wide text-white placeholder:font-sans placeholder:normal-case placeholder:text-sky-100/40 focus:border-sky-300/70 focus:outline-none"
              />
              <button
                type="submit"
                className="h-10 shrink-0 rounded-full border border-sky-300/45 bg-sky-500/25 px-5 text-xs font-semibold text-white hover:bg-sky-400/35 whitespace-nowrap cursor-pointer"
              >
                {s.joinByCode}
              </button>
            </form>

            {/* Public Rooms List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-100/90">
                <span>{s.publicRooms}</span>
                <span className="font-mono text-[11px] font-normal text-sky-200/65 tabular-nums">
                  {publicRooms.length}
                </span>
              </div>

              {loadingRooms && publicRooms.length === 0 ? (
                <div className="flex items-center justify-center py-8 text-xs text-sky-100/65 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{s.loading}</span>
                </div>
              ) : publicRooms.length === 0 ? (
                <div className="rounded-2xl border border-sky-300/20 bg-white/[0.05] p-6 text-center space-y-2 backdrop-blur-md">
                  <p className="text-xs text-sky-50/90">{s.noPublicRooms}</p>
                  <p className="text-[11px] text-sky-100/55">{s.noPublicRoomsHint}</p>
                </div>
              ) : (
                <div className="divide-y divide-sky-200/12 rounded-2xl border border-sky-300/20 bg-white/[0.05] backdrop-blur-md">
                  {publicRooms.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                          <span className="truncate">{item.title}</span>
                          {item.isLocked && (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-label={s.locked} />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-sky-100/65">
                          <span>{item.hostName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.dafLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums font-mono">
                            {item.participantCount}/{item.maxParticipants}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{getChavrutaStudyLevelMeta(item.studyLevel, activeLang).label}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={item.isLocked || item.participantCount >= item.maxParticipants}
                        onClick={() => {
                          setPendingTargetCode(item.id);
                          setLobbyError(null);
                          setSubMode('prejoin');
                        }}
                        className="h-9 shrink-0 rounded-full border border-sky-300/50 bg-sky-500/25 px-4 text-xs font-semibold text-white hover:bg-sky-400/35 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        {s.join}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {!livekitServerReady && (
                <p className="text-[11px] text-sky-100/60 leading-relaxed">
                  {s.livekitSetupHint}
                </p>
              )}
            </div>
          </>
        )}

        {subMode === 'create' && (
          <form onSubmit={(e) => void handleCreateRoom(e)} className="space-y-3.5">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-sky-100">{s.yourName}</span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={s.namePlaceholder}
                className="h-10 w-full rounded-xl border border-sky-200/25 bg-[#040d23]/80 px-3 text-sm text-white focus:border-sky-300/70 focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-sky-100">{s.roomTitleLabel}</span>
              <input
                type="text"
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                placeholder={s.roomTitlePlaceholder(passageContext.folioLabel)}
                className="h-10 w-full rounded-xl border border-sky-200/25 bg-[#040d23]/80 px-3 text-sm text-white focus:border-sky-300/70 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 text-xs">
                <span className="font-medium text-sky-100">{s.visibility}</span>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#040d23]/80 p-1 border border-sky-200/20">
                  <button
                    type="button"
                    onClick={() => setVisibility('public')}
                    className={`h-8 rounded-lg text-xs font-medium cursor-pointer ${
                      visibility === 'public'
                        ? 'bg-sky-500/35 text-white'
                        : 'text-sky-100/65 hover:text-white'
                    }`}
                  >
                    {s.visibilityPublic}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('private')}
                    className={`h-8 rounded-lg text-xs font-medium cursor-pointer ${
                      visibility === 'private'
                        ? 'bg-sky-500/35 text-white'
                        : 'text-sky-100/65 hover:text-white'
                    }`}
                  >
                    {s.visibilityPrivate}
                  </button>
                </div>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-sky-100">{s.studyLevel}</span>
                <select
                  value={studyLevel}
                  onChange={(e) => setStudyLevel(e.target.value as ChavrutaStudyLevel)}
                  className="h-10 w-full rounded-xl border border-sky-200/25 bg-[#040d23]/80 px-3 text-xs text-white focus:border-sky-300/70 focus:outline-none"
                >
                  {CHAVRUTA_STUDY_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {getChavrutaStudyLevelMeta(lvl, activeLang).label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-2 border-t border-sky-200/15 pt-3 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>{s.createAllowSelfUnmute}</span>
                <input
                  type="checkbox"
                  checked={allowSelfUnmute}
                  onChange={(e) => setAllowSelfUnmute(e.target.checked)}
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>{s.createAllowAskRabbi}</span>
                <input
                  type="checkbox"
                  checked={allowAskRabbi}
                  onChange={(e) => setAllowAskRabbi(e.target.checked)}
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={busySubmit}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-sky-400 to-blue-600 px-5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(56,189,248,0.4)] hover:from-sky-300 hover:to-blue-500 disabled:opacity-50 cursor-pointer"
              >
                {busySubmit && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{s.createAndEnter}</span>
              </button>
            </div>
          </form>
        )}

        {subMode === 'prejoin' && (
          <form onSubmit={(e) => void handleEnterByCode(e)} className="space-y-4">
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-sky-300/25 bg-[#05102b]">
              {prejoinCamOn && prejoinStream ? (
                <video
                  ref={prejoinVideoRef}
                  muted
                  playsInline
                  autoPlay
                  className="h-full w-full object-cover -scale-x-100"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-sky-100/65">
                  <VideoOff className="h-7 w-7 opacity-65" />
                  <span>{s.cameraOffLabel}</span>
                </div>
              )}
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPrejoinMicOn((v) => !v)}
                  className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md cursor-pointer ${
                    prejoinMicOn
                      ? 'border-sky-200 bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-[0_0_20px_rgba(56,189,248,0.5)]'
                      : 'border-white/25 bg-black/65 text-rose-300'
                  }`}
                  aria-label={prejoinMicOn ? s.micOn : s.micOff}
                >
                  {prejoinMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPrejoinCamOn((v) => !v)}
                  className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md cursor-pointer ${
                    prejoinCamOn
                      ? 'border-sky-200 bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-[0_0_20px_rgba(56,189,248,0.5)]'
                      : 'border-white/25 bg-black/65 text-rose-300'
                  }`}
                  aria-label={prejoinCamOn ? s.cameraOn : s.cameraOff}
                >
                  {prejoinCamOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-sky-100">{s.yourName}</span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={s.namePlaceholder}
                className="h-10 w-full rounded-xl border border-sky-200/25 bg-[#040d23]/80 px-3 text-sm text-white focus:border-sky-300/70 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={busySubmit}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-sky-400 to-blue-600 px-5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(56,189,248,0.4)] hover:from-sky-300 hover:to-blue-500 disabled:opacity-50 cursor-pointer"
            >
              {busySubmit && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{s.enterRoom}</span>
            </button>
          </form>
        )}
      </div>
    </section>
  );
};
