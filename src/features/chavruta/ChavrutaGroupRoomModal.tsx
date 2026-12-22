import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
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
  Share2,
  Shield,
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
import type { useChavrutaRoom } from './useChavrutaRoom';
import {
  CHAVRUTA_STUDY_LEVELS,
  RABBI_STATE_META,
  getChavrutaStudyLevelMeta,
  type ChavrutaPassageContext,
  type ChavrutaStudyLevel,
} from './chavrutaTypes';
import { formatPassageContextText, normalizeChavrutaLang } from './chavrutaPrompt';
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
  res: Response
): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!ct.includes('application/json')) {
    return {
      ok: false,
      message: `სერვერის API პასუხი არასწორია (HTTP ${res.status}). შეამოწმეთ დომეინის /api/talmud/rooms მარშრუტი.`,
    };
  }
  try {
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      message: `სერვერის JSON პასუხის წაკითხვა ვერ მოხერხდა (HTTP ${res.status}).`,
    };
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
  const [showGeminiSettings, setShowGeminiSettings] = useState<boolean>(false);
  const [showContextDrawer, setShowContextDrawer] = useState<boolean>(false);
  const [dafSyncEnabled, setDafSyncEnabled] = useState<boolean>(() => loadDafSyncEnabled());
  const [chatDraft, setChatDraft] = useState<string>('');
  const [chatTarget, setChatTarget] = useState<'room' | 'rabbi'>('room');
  const [copiedInvite, setCopiedInvite] = useState<'link' | 'code' | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const hostMenuRef = useRef<HTMLDivElement | null>(null);
  const autoStartPendingRef = useRef<boolean>(false);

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
    const settings = loadGeminiSettings();
    const userKey =
      settings.byokEnabled && settings.apiKey.trim().length > 0
        ? settings.apiKey.trim()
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
      }>(res);
      if (!parsed.ok) {
        setLobbyError(parsed.message);
        return;
      }
      const json = parsed.data;
      if (!res.ok || !json.ok) {
        setLobbyError(json.message || 'ოთახების ჩატვირთვა ვერ მოხერხდა.');
        return;
      }
      setPublicRooms(Array.isArray(json.rooms) ? json.rooms : []);
      setLivekitServerReady(Boolean(json.livekitConfigured));
      setRoomWsSupported(json.roomWsSupported !== false);
    } catch {
      setLobbyError('სერვერთან დაკავშირება ვერ მოხერხდა.');
    } finally {
      setLoadingRooms(false);
    }
  }, []);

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
      return 'ეს ოთახი ვადაგასულია ან დახურულია უმოქმედობის გამო. სთხოვეთ მასპინძელს ახალი ბმული ან შექმენით ახალი ოთახი.';
    }
    if (code === 'room_not_found' || status === 404) {
      return 'ამ მოწვევის კოდით აქტიური ოთახი ვერ მოიძებნა. გადაამოწმეთ კოდი ან მოითხოვეთ ახალი ბმული მასპინძლისგან.';
    }
    if (code === 'room_locked' || status === 403) {
      return 'ეს ოთახი დროებით ჩაკეტილია მასპინძლის მიერ.';
    }
    if (code === 'room_full' || status === 409) {
      return `ოთახი სავსეა (${CHAVRUTA_ROOM_MAX_PARTICIPANTS}/${CHAVRUTA_ROOM_MAX_PARTICIPANTS}).`;
    }
    if (code === 'room_store_unavailable' || status === 503 || status === 502) {
      return fallback || 'ოთახების საცავი დროებით მიუწვდომელია — შეამოწმეთ Supabase ან relay სერვერის კონფიგურაცია.';
    }
    return fallback || 'ოთახში შესვლა ვერ მოხერხდა.';
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeDisplayName(displayName);
    const cleanTitle = sanitizeRoomTitle(roomTitle) || `${passageContext.folioLabel} — ხავრუთა`;
    if (!cleanName) {
      setLobbyError('გთხოვთ შეიყვანოთ თქვენი სახელი.');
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
      >(res);
      if (!parsed.ok) {
        setLobbyError(parsed.message);
        return;
      }
      const json = parsed.data;
      if (!res.ok || !json.ok) {
        setLobbyError(formatRoomError(json.code, res.status, json.message || 'ოთახის შექმნა ვერ მოხერხდა.'));
        return;
      }
      stopPrejoinPreview();
      autoStartPendingRef.current = true;
      await room.enterRoom(json, cleanName, !prejoinMicOn, prejoinCamOn);
      setRoomTitle('');
    } catch {
      setLobbyError('ქსელის შეცდომა ოთახის შექმნისას.');
    } finally {
      setBusySubmit(false);
    }
  };

  const handleEnterByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCode = extractInviteCodeFromInput(pendingTargetCode || inviteInput);
    const cleanName = sanitizeDisplayName(displayName);
    if (!targetCode) {
      setLobbyError('გთხოვთ შეიყვანოთ მოწვევის კოდი ან ბმული.');
      return;
    }
    if (!cleanName) {
      setLobbyError('გთხოვთ შეიყვანოთ თქვენი სახელი.');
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
      >(res);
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
      setLobbyError('ქსელის შეცდომა ოთახში შესვლისას.');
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
          title: room.roomMeta?.title || 'ხავრუთა Live',
          text: `შემოგვიერთდით ხავრუთა Live სწავლაში (კოდი: ${code})`,
          url,
        });
        return;
      } catch {
        // User canceled share or share unavailable; fallback to copy below.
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

  if (!open) return null;

  // =========================================================================
  // VIEW 1: ACTIVE ZOOM-STYLE GROUP ROOM
  // =========================================================================
  if (room.inRoom && room.roomMeta) {
    const rabbiMeta = RABBI_STATE_META[room.rabbi.expression];
    const hasFloor = room.rabbi.floorParticipantId === room.selfId;
    const isRabbiMissingKey =
      room.rabbi.status === 'error' &&
      (room.rabbi.errorCode === 'missing_api_key' || room.rabbi.errorCode === 'user_key_failed');
    const rabbiSubtitle =
      room.rabbi.status === 'connecting'
        ? 'რაბი აბრაამი უერთდება ოთახს…'
        : room.rabbi.status === 'rotating'
          ? 'სესია ახლდება — შეგიძლიათ თავიდან ჩართოთ'
          : room.rabbi.status === 'connected'
            ? room.rabbi.floorParticipantName
              ? `მიკროფონი რაბისთან: ${room.rabbi.floorParticipantName}`
              : 'მიკროფონი თავისუფალია'
            : room.rabbi.status === 'error'
              ? room.rabbi.errorMessage || 'რაბისთან კავშირის შეცდომა.'
              : room.isModerator
                ? 'რაბი გამორთულია — ჩასართავად დააჭირეთ „ჩართე რაბი“'
                : 'რაბი ამჟამად გამორთულია — მასპინძელი ჩართავს';
    const dafSyncedWithHost =
      room.syncedDaf &&
      room.syncedDaf.tractateId === passageContext.tractateId &&
      room.syncedDaf.dafId === passageContext.dafId;

    return (
      <section
        data-testid="chavruta-group-room-active"
        aria-label="ჯგუფური ხავრუთას ოთახი"
        className={`flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#0a0e18] text-[#f5f0e3] ${
          isFullscreen
            ? 'fixed inset-0 z-[430]'
            : 'rounded-2xl border border-amber-300/35'
        }`}
      >
        {/* Top Bar (Clean, single-line controls, unboxed zero-pill metadata) */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200/15 bg-[#0d1322] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="truncate font-semibold text-[#f8e7be]">
              {room.roomMeta.title}
            </span>
            <span className="text-amber-100/35" aria-hidden="true">·</span>
            <span className="shrink-0 font-mono text-[11px] text-amber-100/75 tabular-nums">
              {room.participants.length}/{CHAVRUTA_ROOM_MAX_PARTICIPANTS}
            </span>
            {room.settings.isLocked && (
              <>
                <span className="text-amber-100/35" aria-hidden="true">·</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-amber-300">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>ჩაკეტილი</span>
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="chavruta-room-copy-invite-link-btn"
              onClick={() => void handleCopyInviteLink()}
              title={`მოწვევის ბმულის კოპირება: ${buildRoomInviteUrl(room.roomMeta.inviteCode)}`}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/15 px-2.5 text-[11px] font-semibold text-amber-100 hover:border-amber-300/70 hover:bg-amber-400/25 whitespace-nowrap cursor-pointer"
            >
              {copiedInvite === 'link' ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {copiedInvite === 'link' ? 'ლინკი დაკოპირდა' : 'ლინკით მოწვევა'}
              </span>
            </button>
            <button
              type="button"
              data-testid="chavruta-room-copy-code-btn"
              onClick={() => void handleCopyInviteCode()}
              title={`მოწვევის კოდის კოპირება: ${room.roomMeta.inviteCode}`}
              className="hidden md:inline-flex h-8 items-center gap-1 rounded-lg border border-amber-300/22 bg-[#141c2e] px-2 text-[10.5px] font-mono font-medium text-amber-100/85 hover:border-amber-300/50 whitespace-nowrap cursor-pointer"
            >
              {copiedInvite === 'code' ? (
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3 text-amber-300/80" aria-hidden="true" />
              )}
              <span>{copiedInvite === 'code' ? 'კოდი!' : room.roomMeta.inviteCode}</span>
            </button>
            {canNativeShare && (
              <button
                type="button"
                data-testid="chavruta-room-share-link-btn"
                onClick={() => void handleShareInviteLink()}
                title="მოწვევის ბმულის გაზიარება"
                aria-label="ბმულის გაზიარება"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/18 bg-[#141c2e] text-amber-100 hover:border-amber-300/50 cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === 'spotlight' ? 'gallery' : 'spotlight'))}
              title={layoutMode === 'spotlight' ? 'გალერეის ხედი' : 'სპოტლაიტის ხედი'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/18 bg-[#141c2e] text-amber-100 hover:border-amber-300/50 cursor-pointer"
              aria-label="Toggle video grid layout"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'პანელში დაბრუნება' : 'სრული ეკრანი'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/18 bg-[#141c2e] text-amber-100 hover:border-amber-300/50 cursor-pointer"
              aria-label="Toggle room fullscreen"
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
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-200/12 bg-[#101728] px-3 py-1.5 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5 text-amber-100/85">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
              <span className="truncate">
                დაფი: <strong className="font-semibold text-white">{room.syncedDaf.folioLabel}</strong>
                {!room.isModerator && (
                  <span className="text-amber-100/55"> · {room.syncedDaf.updatedByName}</span>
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
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300/40 bg-amber-400/15 px-2 text-[10.5px] font-semibold text-amber-100 hover:bg-amber-400/25 whitespace-nowrap cursor-pointer"
                >
                  <span>ჩემი დაფის სინქრონი</span>
                </button>
              ) : !room.followHost || !dafSyncedWithHost ? (
                <button
                  type="button"
                  onClick={() => {
                    room.setFollowHost(true);
                    if (room.syncedDaf) onRequestDafJump?.(room.syncedDaf);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300/45 bg-amber-400/20 px-2 text-[10.5px] font-semibold text-amber-100 whitespace-nowrap cursor-pointer"
                >
                  <span>მასპინძელთან დაბრუნება</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => room.setFollowHost(false)}
                  className="inline-flex h-7 items-center rounded-md px-2 text-[10.5px] text-amber-100/70 hover:text-amber-50 whitespace-nowrap cursor-pointer"
                >
                  მივყვები მასპინძელს · გადახედვა
                </button>
              )}
            </div>
          </div>
        )}

        {/* Honest SFU media status notice when LiveKit keys are not yet configured */}
        {!room.roomMeta.livekitConfigured && (
          <div className="shrink-0 border-b border-amber-300/20 bg-amber-950/30 px-3 py-1 text-[10.5px] text-amber-100/85">
            ოთახი, ჩატი, ხელის აწევა, დაფის სინქრონი, ეკრანის გაზიარება (WebRTC) და საერთო AI რაბის ხმა მუშაობს ლაივში. სხვა მონაწილეების კამერა და ხმა ჩაირთვება LiveKit გასაღებების დამატების შემდეგ (Settings → Secrets).
          </div>
        )}

        {/* Error / Calm media notice strip */}
        {(room.errorMessage || room.mediaNotice || room.connectionStatus === 'reconnecting') && (() => {
          const isCalmMediaOnly = !room.errorMessage && room.connectionStatus !== 'reconnecting' && Boolean(room.mediaNotice);
          return (
            <div
              className={
                isCalmMediaOnly
                  ? 'flex shrink-0 items-center justify-between gap-2 border-b border-amber-300/20 bg-amber-950/30 px-3 py-1 text-[11px] text-amber-100/90'
                  : 'flex shrink-0 items-center justify-between gap-2 border-b border-rose-400/30 bg-rose-950/45 px-3 py-1 text-[11px] text-rose-100'
              }
            >
              <span className="min-w-0 flex-1 break-words">
                {room.connectionStatus === 'reconnecting'
                  ? 'ხელახალი დაკავშირება ოთახთან…'
                  : room.errorMessage || room.mediaNotice}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {room.connectionStatus === 'error' && (
                  <button
                    type="button"
                    onClick={room.retryConnection}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-rose-300/50 bg-rose-500/25 px-2 text-[10.5px] font-semibold text-white hover:bg-rose-500/40 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>ხელახლა ცდა</span>
                  </button>
                )}
                {room.mediaNotice && (
                  <button
                    type="button"
                    onClick={room.clearMediaNotice}
                    className={
                      isCalmMediaOnly
                        ? 'shrink-0 text-amber-200/80 hover:text-amber-100 cursor-pointer'
                        : 'shrink-0 text-rose-200 hover:text-white cursor-pointer'
                    }
                    aria-label="Dismiss notice"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Shared AI Rabbi Avraham Compact Stage */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-300/20 bg-[linear-gradient(90deg,rgba(20,26,42,0.95)_0%,rgba(12,16,28,0.98)_100%)] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${
                room.isRabbiSpeaking
                  ? 'border-amber-300 bg-amber-400/20'
                  : isRabbiLive
                    ? 'border-amber-300/50 bg-[#151e32]'
                    : 'border-amber-200/20 bg-[#111726]'
              }`}
            >
              <Sparkles
                className={`h-5 w-5 ${isRabbiLive ? 'text-amber-300' : 'text-amber-100/45'}`}
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#fae7b5]">
                <span>რაბი აბრაამი</span>
                <span className="text-amber-100/35" aria-hidden="true">·</span>
                <span
                  className={`text-[11px] font-normal ${
                    room.rabbi.status === 'error'
                      ? 'text-rose-200'
                      : isRabbiLive
                        ? 'text-emerald-200'
                        : room.rabbi.status === 'connecting'
                          ? 'text-amber-200'
                          : 'text-amber-100/75'
                  }`}
                >
                  {room.rabbi.status === 'connected'
                    ? rabbiMeta.labelHe
                    : room.rabbi.status === 'connecting'
                      ? 'იკავშირებს…'
                      : room.rabbi.status === 'rotating'
                        ? 'ახლდება…'
                        : room.rabbi.status === 'error'
                          ? 'შეცდომა'
                          : 'გამორთულია'}
                </span>
              </div>
              <p
                data-testid="chavruta-room-rabbi-subtitle"
                className={`truncate text-[10.5px] ${
                  room.rabbi.status === 'error' ? 'text-rose-200/90' : 'text-amber-100/65'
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
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  room.isSpeakingToRabbi
                    ? 'border-amber-300 bg-amber-400/25 text-amber-100'
                    : 'border-amber-200/25 bg-[#151e32] text-amber-100 hover:border-amber-300/60'
                }`}
              >
                {room.isSpeakingToRabbi ? (
                  <Mic className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                ) : (
                  <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{room.isSpeakingToRabbi ? 'ვუსმენ' : 'ჰკითხე რაბის'}</span>
              </button>
            )}
            {room.isRabbiSpeaking && (room.isModerator || hasFloor) && (
              <button
                type="button"
                onClick={room.interruptRabbi}
                title="რაბის შეჩერება"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-300/40 bg-[#182035] text-amber-200 hover:bg-amber-400/20 cursor-pointer"
                aria-label="Interrupt Rabbi"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              </button>
            )}
            {room.isModerator && (
              <button
                type="button"
                data-testid="chavruta-room-gemini-settings-btn"
                onClick={() => setShowGeminiSettings(true)}
                title="Gemini გასაღები და პარამეტრები"
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  isRabbiMissingKey
                    ? 'border-amber-300/70 bg-amber-400/20 text-amber-100 hover:bg-amber-400/30'
                    : 'border-amber-200/20 bg-[#151e32] text-amber-100/80 hover:border-amber-300/50'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {isRabbiMissingKey && <span>პარამეტრები</span>}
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
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  isRabbiActive
                    ? 'border-rose-400/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                    : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                }`}
              >
                <span>
                  {isRabbiActive
                    ? 'გამორთვა'
                    : room.rabbi.status === 'error'
                      ? 'ხელახლა ცდა'
                      : 'ჩართე რაბი'}
                </span>
              </button>
            )}
          </div>
        </div>

        {room.visualOffer && (
          <div
            data-testid="chavruta-room-visual-offer-bar"
            role="region"
            aria-label={activeLang === 'ka' ? 'ვიზუალური შეთავაზება' : 'Visual suggestion'}
            className="shrink-0 flex items-center justify-between gap-2 border-b border-amber-300/30 bg-[#141c2e]/95 px-3 py-1.5 text-[11px] text-amber-50"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span className="truncate font-medium">
                {activeLang === 'ka'
                  ? `გსურთ ნახოთ ${getVisualKindLabel(room.visualOffer.kind, activeLang)}: „${room.visualOffer.topic}“?`
                  : `Show ${getVisualKindLabel(room.visualOffer.kind, activeLang)}: "${room.visualOffer.topic}"?`}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                data-testid="chavruta-room-visual-offer-accept"
                onClick={() => void room.acceptVisualOffer()}
                className="inline-flex h-7 items-center rounded-md border border-amber-300/60 bg-[#D4A44A]/25 px-2.5 text-[10.5px] font-semibold text-[#ffe8a6] hover:bg-[#D4A44A]/40 cursor-pointer whitespace-nowrap"
              >
                {activeLang === 'ka' ? 'ჩვენება' : 'Show'}
              </button>
              <button
                type="button"
                data-testid="chavruta-room-visual-offer-dismiss"
                onClick={room.dismissVisualOffer}
                aria-label={activeLang === 'ka' ? 'დახურვა' : 'Dismiss'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 text-amber-100/75 hover:bg-white/10 hover:text-amber-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Main Body: Video Grid + Optional Side Panel (Participants / Chat) */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row overflow-hidden">
          {/* Video Grid */}
          <div className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-2.5">
            {isRabbiActive && (
              <div
                data-testid="chavruta-room-rabbi-avatar"
                className={`relative mx-auto w-full overflow-hidden rounded-xl border bg-[#070a12] ${
                  room.isRabbiSpeaking
                    ? 'border-amber-300 shadow-[0_0_24px_rgba(243,203,119,0.22)]'
                    : 'border-amber-300/45'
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
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-[#05080f]/92 via-[#05080f]/55 to-transparent px-2.5 py-1.5 text-[11px]">
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[#fae7b5]">
                    <Sparkles className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
                    <span className="truncate">რაბი აბრაამი</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-amber-100/85">
                    {room.rabbi.status === 'connecting'
                      ? 'იკავშირებს…'
                      : room.rabbi.floorParticipantName
                        ? `საუბრობს: ${room.rabbi.floorParticipantName}`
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
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-400/35 bg-sky-950/35 px-2.5 py-1.5 text-[11px] text-sky-100">
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
                    <MonitorUp className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <span className="truncate">
                      {room.activeScreenSharer.id === room.selfId
                        ? 'თქვენ აზიარებთ ეკრანს'
                        : `${room.activeScreenSharer.name} აზიარებს ეკრანს`}
                    </span>
                    {room.screenShareMode !== 'none' && room.activeScreenSharer.id === room.selfId && (
                      <span className="rounded bg-sky-400/20 px-1.5 py-0.5 text-[9.5px] uppercase tracking-wide text-sky-200">
                        {room.screenShareMode === 'livekit' ? 'LiveKit' : 'WebRTC'}
                      </span>
                    )}
                  </span>
                  {room.activeScreenSharer.id === room.selfId && (
                    <button
                      type="button"
                      onClick={() => void room.stopScreenShare()}
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-rose-400/50 bg-rose-500/25 px-2 text-[10.5px] font-semibold text-rose-100 hover:bg-rose-500/40 cursor-pointer whitespace-nowrap"
                    >
                      <MonitorOff className="h-3 w-3" />
                      <span>გაჩერება</span>
                    </button>
                  )}
                </div>
                <div className="w-full max-w-5xl mx-auto">
                  <RoomVideoTile
                    participant={room.activeScreenSharer}
                    isSelf={room.activeScreenSharer.id === room.selfId}
                    isActiveSpeaker={room.activeSpeakerIds.has(room.activeScreenSharer.id)}
                    videoStream={
                      room.activeScreenSharer.id === room.selfId ? room.localScreenStream : null
                    }
                    videoTrack={room.remoteScreenShares.get(room.activeScreenSharer.id)}
                    isScreenShare
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {room.participants.map((p) => (
                    <RoomVideoTile
                      key={p.id}
                      participant={p}
                      isSelf={p.id === room.selfId}
                      isActiveSpeaker={room.activeSpeakerIds.has(p.id)}
                      videoStream={p.id === room.selfId ? room.localVideoStream : null}
                      videoTrack={room.remoteVideoTracks.get(p.id)}
                      compact
                      onClick={room.isModerator ? () => room.hostSetSpotlight(p.id) : undefined}
                    />
                  ))}
                </div>
              </div>
            ) : layoutMode === 'spotlight' && spotlightParticipant ? (
              <div className="flex h-full flex-col gap-2">
                <div className="w-full max-w-3xl mx-auto">
                  <RoomVideoTile
                    participant={spotlightParticipant}
                    isSelf={spotlightParticipant.id === room.selfId}
                    isActiveSpeaker={room.activeSpeakerIds.has(spotlightParticipant.id)}
                    videoStream={
                      spotlightParticipant.id === room.selfId ? room.localVideoStream : null
                    }
                    videoTrack={room.remoteVideoTracks.get(spotlightParticipant.id)}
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
                      .map((p) => (
                        <RoomVideoTile
                          key={p.id}
                          participant={p}
                          isSelf={p.id === room.selfId}
                          isActiveSpeaker={room.activeSpeakerIds.has(p.id)}
                          videoStream={p.id === room.selfId ? room.localVideoStream : null}
                          videoTrack={room.remoteVideoTracks.get(p.id)}
                          compact
                          onClick={
                            room.isModerator ? () => room.hostSetSpotlight(p.id) : undefined
                          }
                        />
                      ))}
                  </div>
                )}
              </div>
            ) : (
              <div
                className={`grid gap-2 ${
                  room.participants.length <= 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : room.participants.length <= 6
                      ? 'grid-cols-2 md:grid-cols-3'
                      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
                }`}
              >
                {room.participants.map((p) => (
                  <RoomVideoTile
                    key={p.id}
                    participant={p}
                    isSelf={p.id === room.selfId}
                    isActiveSpeaker={room.activeSpeakerIds.has(p.id)}
                    videoStream={p.id === room.selfId ? room.localVideoStream : null}
                    videoTrack={room.remoteVideoTracks.get(p.id)}
                    compact={room.participants.length > 4}
                    onClick={room.isModerator ? () => room.hostSetSpotlight(p.id) : undefined}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Side Drawer: Participants or Chat */}
          {sideTab !== 'none' && (
            <aside className="flex h-[240px] lg:h-auto lg:w-[290px] shrink-0 flex-col border-t lg:border-t-0 lg:border-l border-amber-200/15 bg-[#0c111d]">
              <div className="flex shrink-0 items-center border-b border-amber-200/12 px-2 py-1.5 gap-1">
                <button
                  type="button"
                  onClick={() => setSideTab('chat')}
                  className={`flex-1 h-8 rounded-md text-[11px] font-semibold cursor-pointer ${
                    sideTab === 'chat'
                      ? 'bg-amber-400/20 text-amber-100'
                      : 'text-amber-100/65 hover:text-amber-50'
                  }`}
                >
                  ჩატი
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('participants')}
                  className={`flex-1 h-8 rounded-md text-[11px] font-semibold tabular-nums cursor-pointer ${
                    sideTab === 'participants'
                      ? 'bg-amber-400/20 text-amber-100'
                      : 'text-amber-100/65 hover:text-amber-50'
                  }`}
                >
                  მონაწილეები ({room.participants.length})
                </button>
              </div>

              {sideTab === 'participants' ? (
                <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2">
                  <div
                    data-testid="chavruta-room-invite-card"
                    className="rounded-lg border border-amber-300/25 bg-[#0a101e] p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold text-amber-200">
                      <span className="inline-flex items-center gap-1">
                        <Link2 className="h-3 w-3 text-amber-300" aria-hidden="true" />
                        <span>მოწვევის ბმული</span>
                      </span>
                      <span className="font-mono text-[10px] text-amber-100/70">
                        {room.roomMeta.inviteCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        readOnly
                        value={buildRoomInviteUrl(room.roomMeta.inviteCode)}
                        onFocus={(e) => e.currentTarget.select()}
                        aria-label="მოწვევის ბმული"
                        className="h-7 min-w-0 flex-1 rounded-md border border-amber-200/18 bg-[#060911] px-2 font-mono text-[10px] text-amber-50/90 focus:border-amber-300/50 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink()}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-amber-300/40 bg-amber-400/20 px-2 text-[10px] font-semibold text-amber-100 hover:bg-amber-400/30 cursor-pointer whitespace-nowrap"
                      >
                        {copiedInvite === 'link' ? (
                          <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{copiedInvite === 'link' ? 'მზადაა' : 'კოპირება'}</span>
                      </button>
                    </div>
                  </div>
                  {raisedHands.length > 0 && (
                    <div className="space-y-1 border-b border-amber-200/15 pb-2">
                      <div className="px-1 text-[10.5px] font-semibold text-amber-300">
                        აწეული ხელები ({raisedHands.length})
                      </div>
                      {raisedHands.map((p) => (
                        <div
                          key={`hand-${p.id}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-amber-400/10 px-2 py-1.5 text-[11px]"
                        >
                          <span className="truncate font-medium text-amber-100">{p.name}</span>
                          {room.isModerator && (
                            <button
                              type="button"
                              onClick={() => room.hostGrantFloor(p.id)}
                              className="shrink-0 rounded-md bg-amber-400/25 px-2 py-1 text-[10px] font-semibold text-amber-100 hover:bg-amber-400/40 cursor-pointer"
                            >
                              სიტყვა რაბისთან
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
                          className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-white/5 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            {p.role === 'host' && (
                              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                            )}
                            {p.role === 'cohost' && (
                              <Shield className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                            )}
                            <span className="truncate text-amber-50">
                              {p.name}
                              {isSelf ? ' (თქვენ)' : ''}
                            </span>
                            {p.muted ? (
                              <MicOff className="h-3 w-3 shrink-0 text-rose-300/80" aria-hidden="true" />
                            ) : (
                              <Mic className="h-3 w-3 shrink-0 text-emerald-300" aria-hidden="true" />
                            )}
                          </div>

                          {room.isModerator && !isSelf && p.role !== 'host' && (
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => room.hostGrantFloor(p.hasRabbiFloor ? null : p.id)}
                                title="რაბისთან საუბრის ნებართვა"
                                className={`flex h-7 w-7 items-center justify-center rounded-md cursor-pointer ${
                                  p.hasRabbiFloor
                                    ? 'bg-amber-400/30 text-amber-200'
                                    : 'text-amber-100/70 hover:bg-white/10'
                                }`}
                                aria-label="Grant Rabbi floor"
                              >
                                <Sparkles className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => room.hostMuteParticipant(p.id)}
                                title="გაჩუმება"
                                className="flex h-7 w-7 items-center justify-center rounded-md text-amber-100/70 hover:bg-white/10 cursor-pointer"
                                aria-label="Mute participant"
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
                                  title={
                                    p.role === 'cohost'
                                      ? 'თანამასპინძლობის მოხსნა'
                                      : 'თანამასპინძლად დანიშვნა'
                                  }
                                  className="flex h-7 w-7 items-center justify-center rounded-md text-sky-200/80 hover:bg-white/10 cursor-pointer"
                                  aria-label="Toggle co-host"
                                >
                                  <Shield className="h-3 w-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => room.hostRemoveParticipant(p.id)}
                                title="ოთახიდან გაძევება"
                                className="flex h-7 w-7 items-center justify-center rounded-md text-rose-300/80 hover:bg-rose-500/20 cursor-pointer"
                                aria-label="Remove participant"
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
                    {room.chat.map((msg) => {
                      if (msg.kind === 'system') {
                        return (
                          <div
                            key={msg.id}
                            className="text-center text-[10px] text-amber-100/50"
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
                          className={`rounded-lg px-2.5 py-1.5 ${
                            isRabbiMsg
                              ? 'bg-amber-400/12 border border-amber-300/25'
                              : isRabbiQ
                                ? 'bg-sky-500/12 border border-sky-300/25'
                                : 'bg-white/5'
                          }`}
                        >
                          <div className="mb-0.5 flex items-center justify-between gap-2 text-[10px] text-amber-100/65">
                            <span className="font-semibold text-amber-100/90">
                              {msg.senderName}
                              {isRabbiQ ? ' · კითხვა რაბის' : ''}
                            </span>
                          </div>
                          <p dir="auto" className="whitespace-pre-wrap break-words text-[#f5f0e3]">
                            {msg.text}
                          </p>
                        </div>
                      );
                    })}
                    <div ref={chatEndRef} />
                  </div>

                  <form
                    onSubmit={handleSendChatOrQuestion}
                    className="shrink-0 space-y-1.5 border-t border-amber-200/15 p-2"
                  >
                    <div className="flex items-center gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setChatTarget('room')}
                        className={`rounded px-2 py-0.5 font-semibold cursor-pointer ${
                          chatTarget === 'room'
                            ? 'bg-amber-400/20 text-amber-100'
                            : 'text-amber-100/55 hover:text-amber-100'
                        }`}
                      >
                        ოთახის ჩატი
                      </button>
                      <button
                        type="button"
                        onClick={() => setChatTarget('rabbi')}
                        className={`rounded px-2 py-0.5 font-semibold cursor-pointer ${
                          chatTarget === 'rabbi'
                            ? 'bg-amber-400/20 text-amber-100'
                            : 'text-amber-100/55 hover:text-amber-100'
                        }`}
                      >
                        ჰკითხე რაბის
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={chatDraft}
                        onChange={(e) => setChatDraft(e.target.value)}
                        placeholder={
                          chatTarget === 'rabbi'
                            ? 'დაუსვით კითხვა რაბის…'
                            : 'დაწერეთ შეტყობინება…'
                        }
                        className="h-9 min-w-0 flex-1 rounded-lg border border-amber-200/20 bg-[#080c15] px-2.5 text-xs text-white placeholder:text-amber-100/40 focus:border-amber-300/60 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!chatDraft.trim()}
                        aria-label="Send message"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-300/40 bg-amber-400/20 text-amber-100 hover:bg-amber-400/35 disabled:opacity-40 cursor-pointer"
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

        {/* Zoom-Style Bottom Control Bar */}
        <footer className="relative z-20 flex shrink-0 items-center justify-between gap-1.5 border-t border-amber-200/18 bg-[#0c1221] px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => void room.toggleMic()}
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                room.isMicOn
                  ? 'border-amber-300/45 bg-amber-400/18 text-amber-100'
                  : 'border-white/15 bg-[#151c2f] text-white/80 hover:bg-white/10'
              }`}
            >
              {room.isMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4 text-rose-300" />}
              <span className="hidden sm:inline">{room.isMicOn ? 'ხმა ჩართ.' : 'ხმა გამორთ.'}</span>
            </button>

            <button
              type="button"
              onClick={() => void room.toggleCamera()}
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                room.isCameraOn
                  ? 'border-amber-300/45 bg-amber-400/18 text-amber-100'
                  : 'border-white/15 bg-[#151c2f] text-white/80 hover:bg-white/10'
              }`}
            >
              {room.isCameraOn ? (
                <Video className="h-4 w-4" />
              ) : (
                <VideoOff className="h-4 w-4 text-rose-300" />
              )}
              <span className="hidden sm:inline">კამერა</span>
            </button>

            <button
              type="button"
              data-testid="chavruta-room-screen-share-btn"
              onClick={() => void room.toggleScreenShare()}
              aria-pressed={room.isScreenSharing}
              disabled={!room.isScreenSharing && !room.canShareScreen}
              title={
                room.isScreenSharing
                  ? 'ეკრანის გაზიარების გაჩერება'
                  : !room.canShareScreen
                    ? 'მასპინძელმა დროებით შეზღუდა ეკრანის გაზიარება'
                    : 'ეკრანის გაზიარება'
              }
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                room.isScreenSharing
                  ? 'border-sky-300/70 bg-sky-500/25 text-sky-100'
                  : 'border-white/15 bg-[#151c2f] text-white/80 hover:bg-white/10'
              }`}
            >
              {room.isScreenSharing ? (
                <MonitorOff className="h-4 w-4 text-sky-200" />
              ) : (
                <MonitorUp className="h-4 w-4 text-sky-300" />
              )}
              <span className="hidden sm:inline">
                {room.isScreenSharing ? 'გაჩერება' : 'ეკრანი'}
              </span>
            </button>

            <button
              type="button"
              onClick={room.toggleHandRaise}
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                room.selfParticipant?.handRaisedAt
                  ? 'border-amber-300 bg-amber-400/30 text-amber-100'
                  : 'border-white/15 bg-[#151c2f] text-white/80 hover:bg-white/10'
              }`}
            >
              <Hand className="h-4 w-4" />
              <span className="hidden sm:inline">ხელი</span>
            </button>

            <button
              type="button"
              onClick={() => setSideTab((t) => (t === 'participants' ? 'none' : 'participants'))}
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold tabular-nums whitespace-nowrap cursor-pointer ${
                sideTab === 'participants'
                  ? 'border-amber-300/45 bg-amber-400/18 text-amber-100'
                  : 'border-white/15 bg-[#151c2f] text-white/80 hover:bg-white/10'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>{room.participants.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setSideTab((t) => (t === 'chat' ? 'none' : 'chat'))}
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                sideTab === 'chat'
                  ? 'border-amber-300/45 bg-amber-400/18 text-amber-100'
                  : 'border-white/15 bg-[#151c2f] text-white/80 hover:bg-white/10'
              }`}
            >
              <MessageSquareText className="h-4 w-4" />
              <span className="hidden sm:inline">ჩატი</span>
            </button>

            <button
              type="button"
              data-testid="chavruta-room-context-btn"
              aria-pressed={showContextDrawer}
              title={
                room.isModerator
                  ? 'ტექსტის ან ფაილის დამატება ოთახის კონტექსტში'
                  : 'ოთახის მიმაგრებული წყაროების ნახვა'
              }
              onClick={() => setShowContextDrawer(true)}
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                showContextDrawer || room.attachedContexts.length > 0
                  ? 'border-amber-300/45 bg-amber-400/18 text-amber-100'
                  : 'border-white/15 bg-[#151c2f] text-white/80 hover:bg-white/10'
              }`}
            >
              <FileText className="h-4 w-4 text-amber-300" />
              <span className="hidden sm:inline">წყარო</span>
              {room.attachedContexts.length > 0 && (
                <span className="tabular-nums text-[10px] text-amber-200">
                  · {room.attachedContexts.length}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="chavruta-room-visual-btn"
              aria-pressed={room.visualOpen}
              title={
                room.isModerator
                  ? 'რუკა, სქემა ან სურათების გაზიარება ოთახში'
                  : 'ოთახის ვიზუალური განმარტების ნახვა'
              }
              onClick={() => room.openVisualStudio()}
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                room.visualOpen || room.visualHistory.length > 0
                  ? 'border-amber-300/45 bg-amber-400/18 text-amber-100'
                  : 'border-white/15 bg-[#151c2f] text-white/80 hover:bg-white/10'
              }`}
            >
              <ImageIcon className="h-4 w-4 text-amber-300" />
              <span className="hidden sm:inline">ვიზუალი</span>
              {room.visualHistory.length > 0 && (
                <span className="tabular-nums text-[10px] text-amber-200">
                  · {room.visualHistory.length}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="chavruta-room-daf-sync-toggle"
              aria-pressed={dafSyncEnabled}
              title={
                dafSyncEnabled
                  ? 'დაფთან ავტომატური გაყოლა ჩართულია'
                  : 'დაფთან ავტომატური გაყოლა გამორთულია'
              }
              onClick={() => {
                setDafSyncEnabled((prev) => {
                  const next = !prev;
                  saveDafSyncEnabled(next);
                  return next;
                });
              }}
              className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                dafSyncEnabled
                  ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100'
                  : 'border-white/15 bg-[#151c2f] text-white/65 hover:bg-white/10'
              }`}
            >
              <Crosshair className={`h-4 w-4 ${dafSyncEnabled ? 'text-emerald-300' : 'text-white/55'}`} />
              <span className="hidden sm:inline">სინქი</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {room.isModerator && (
              <div ref={hostMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  data-testid="chavruta-host-menu-btn"
                  aria-haspopup="menu"
                  aria-expanded={showHostMenu}
                  onClick={() => setShowHostMenu((v) => !v)}
                  className={`inline-flex h-10 min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                    showHostMenu
                      ? 'border-amber-300 bg-amber-400/25 text-amber-50'
                      : 'border-amber-300/35 bg-[#151c2f] text-amber-100 hover:bg-amber-400/15'
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  <span className="hidden sm:inline">მართვა</span>
                </button>
                {showHostMenu && (
                  <div
                    role="menu"
                    data-testid="chavruta-host-menu"
                    aria-label="ოთახის მართვა"
                    className="absolute bottom-full right-0 mb-2 z-[450] w-64 max-w-[calc(100vw-24px)] rounded-xl border border-amber-300/45 bg-[#0d1323] p-2 shadow-[0_14px_38px_rgba(0,0,0,0.8)] space-y-1.5 text-[11.5px]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        room.hostMuteAll();
                        setShowHostMenu(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-amber-50 hover:bg-white/10 cursor-pointer"
                    >
                      <VolumeX className="h-4 w-4 text-rose-300 shrink-0" />
                      <span>ყველას გაჩუმება</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        room.hostUpdateSettings({ isLocked: !room.settings.isLocked })
                      }
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-amber-50 hover:bg-white/10 cursor-pointer"
                    >
                      {room.settings.isLocked ? (
                        <Unlock className="h-4 w-4 text-emerald-300 shrink-0" />
                      ) : (
                        <Lock className="h-4 w-4 text-amber-300 shrink-0" />
                      )}
                      <span>
                        {room.settings.isLocked ? 'ოთახის გახსნა' : 'ოთახის ჩაკეტვა'}
                      </span>
                    </button>
                    <label className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 hover:bg-white/5 cursor-pointer">
                      <span>მიკროფონის თავისუფალი ჩართვა</span>
                      <input
                        type="checkbox"
                        checked={room.settings.allowSelfUnmute}
                        onChange={(e) =>
                          room.hostUpdateSettings({ allowSelfUnmute: e.target.checked })
                        }
                        className="accent-amber-400"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 hover:bg-white/5 cursor-pointer">
                      <span>რაბისთვის კითხვის უფლება</span>
                      <input
                        type="checkbox"
                        checked={room.settings.allowParticipantAskRabbi}
                        onChange={(e) =>
                          room.hostUpdateSettings({ allowParticipantAskRabbi: e.target.checked })
                        }
                        className="accent-amber-400"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 hover:bg-white/5 cursor-pointer">
                      <span>ეკრანის გაზიარების უფლება</span>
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

            <button
              type="button"
              onClick={() => {
                setIsFullscreen(false);
                onFullWidthChange?.(false);
                void room.leaveRoom();
              }}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-[11px] font-semibold text-white hover:bg-rose-500 whitespace-nowrap cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" />
              <span>გასვლა</span>
            </button>
          </div>
        </footer>

        {showGeminiSettings && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Gemini გასაღების პარამეტრები"
            className="fixed inset-0 z-[460] flex items-center justify-center bg-black/75 p-4"
            onClick={() => setShowGeminiSettings(false)}
          >
            <div
              className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-amber-300/40 bg-[#0b101d] text-[#f5f0e3] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200/15 bg-[#0f1629] px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#fae7b5]">
                  <KeyRound className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span>Gemini გასაღები (რაბი აბრაამისთვის)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGeminiSettings(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/20 text-amber-100/80 hover:bg-white/10 cursor-pointer"
                  aria-label="Close settings"
                >
                  <X className="h-4 w-4" />
                </button>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
                <p className="text-xs leading-relaxed text-amber-100/75">
                  პირველ რიგში გამოიყენება ამ მოწყობილობაზე შენახული თქვენი Gemini გასაღები (მხოლოდ სესიის მეხსიერებაში), ხოლო მისი არარსებობისას — სერვერის <span className="font-mono text-amber-200">GEMINI_API_KEY</span>.
                </p>
                <GeminiSettingsSection isDark />
              </div>
              <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-amber-200/15 bg-[#0f1629] px-4 py-3">
                <button
                  type="button"
                  onClick={() => setShowGeminiSettings(false)}
                  className="h-9 rounded-lg border border-amber-200/25 px-3 text-xs text-amber-100 hover:bg-white/10 cursor-pointer"
                >
                  დახურვა
                </button>
                {room.isModerator && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowGeminiSettings(false);
                      startRabbiWithBestKey();
                    }}
                    className="h-9 rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    ჩართე რაბი ახლა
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
  // VIEW 2: LOBBY / CREATE / PRE-JOIN
  // =========================================================================
  return (
    <section
      data-testid="chavruta-group-room-lobby"
      aria-label="ჯგუფური ხავრუთას ოთახები"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-amber-300/35 bg-[#0a0e18] text-[#f5f0e3]"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200/15 bg-[#0d1322] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {subMode !== 'browse' && (
            <button
              type="button"
              onClick={() => {
                setLobbyError(null);
                setPendingTargetCode(null);
                setSubMode('browse');
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200/20 hover:bg-white/10 cursor-pointer"
              aria-label="Back to rooms list"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-[#fae7b5]">
              {subMode === 'create'
                ? 'ახალი ხავრუთას ოთახი'
                : subMode === 'prejoin'
                  ? 'შესვლა ოთახში'
                  : 'ჯგუფური ხავრუთა (Live Rooms)'}
            </h2>
            <p className="truncate text-[11px] text-amber-100/60">
              კამერა · ხმა · საერთო AI რაბი · სინქრონული დაფი · 20 მონაწილემდე
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            stopPrejoinPreview();
            onClose();
          }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-200/20 text-amber-100/80 hover:bg-white/10 cursor-pointer"
          aria-label="Close group rooms"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
        {!roomWsSupported && (
          <div
            role="status"
            data-testid="chavruta-room-ws-warning"
            className="rounded-lg border border-amber-300/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-100"
          >
            ამ დომეინზე რეალურ დროში სასწავლო ოთახის WebSocket სერვერი ჯერ არ არის კონფიგურირებული (საჭიროა Node.js/Cloudflare WS ან <code className="font-mono text-[10.5px]">CHAVRUTA_ROOM_WS_RELAY_URL</code>).
          </div>
        )}
        {lobbyError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-400/40 bg-rose-950/45 px-3 py-2 text-xs text-rose-100"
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
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-400 px-4 text-xs font-semibold text-stone-950 hover:bg-amber-300 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>ახალი ოთახის შექმნა</span>
              </button>
              <button
                type="button"
                onClick={() => void fetchPublicRooms()}
                disabled={loadingRooms}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-amber-200/25 px-3 text-xs font-medium text-amber-100 hover:bg-white/5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                <span>განახლება</span>
              </button>
            </div>

            {/* Join by Invite Code or Full Invite Link */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const norm = extractInviteCodeFromInput(inviteInput);
                if (!norm) {
                  setLobbyError('შეიყვანეთ მოწვევის კოდი ან სრული ბმული.');
                  return;
                }
                setInviteInput(norm);
                setPendingTargetCode(norm);
                setLobbyError(null);
                setSubMode('prejoin');
              }}
              className="flex flex-col sm:flex-row gap-2 border-y border-amber-200/12 py-3"
            >
              <input
                type="text"
                data-testid="chavruta-room-invite-input"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="მოწვევის კოდი ან ბმული (მაგ: ABCD-1234 ან https://...?chavrutaRoom=...)"
                className="h-10 min-w-0 flex-1 rounded-lg border border-amber-200/20 bg-[#070a12] px-3 font-mono text-xs tracking-wide text-white placeholder:font-sans placeholder:normal-case placeholder:text-amber-100/40 focus:border-amber-300/60 focus:outline-none"
              />
              <button
                type="submit"
                className="h-10 shrink-0 rounded-lg border border-amber-300/40 bg-amber-400/15 px-4 text-xs font-semibold text-amber-100 hover:bg-amber-400/25 whitespace-nowrap cursor-pointer"
              >
                კოდით / ბმულით შესვლა
              </button>
            </form>

            {/* Public Rooms List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-100/80">
                <span>საჯარო ოთახები</span>
                <span className="font-mono text-[11px] font-normal text-amber-100/55 tabular-nums">
                  {publicRooms.length}
                </span>
              </div>

              {loadingRooms && publicRooms.length === 0 ? (
                <div className="flex items-center justify-center py-8 text-xs text-amber-100/60 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>იტვირთება…</span>
                </div>
              ) : publicRooms.length === 0 ? (
                <div className="rounded-xl border border-amber-200/12 bg-[#0d1322]/70 p-6 text-center space-y-2">
                  <p className="text-xs text-amber-100/75">
                    ამჟამად ღია საჯარო ოთახები არ არის.
                  </p>
                  <p className="text-[11px] text-amber-100/50">
                    შექმენით პირველი ოთახი და გაუზიარეთ ბმული სხვებს.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-amber-200/10 rounded-xl border border-amber-200/15 bg-[#0d1322]/75">
                  {publicRooms.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                          <span className="truncate">{item.title}</span>
                          {item.isLocked && (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-label="Locked" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-amber-100/60">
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
                        className="h-9 shrink-0 rounded-lg border border-amber-300/45 bg-amber-400/18 px-3.5 text-xs font-semibold text-amber-100 hover:bg-amber-400/30 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        შესვლა
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {!livekitServerReady && (
                <p className="text-[11px] text-amber-100/55 leading-relaxed">
                  შენიშვნა: ოთახები, ჩატი, ხელის აწევა, დაფის სინქრონი და საერთო AI რაბის ხმა მუშაობს დაუყოვნებლივ. მრავალმომხმარებლიანი კამერისა და ხმის ნაკადებისთვის საჭიროა LiveKit სერვერის გასაღებები (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) Settings → Secrets-ში.
                </p>
              )}
            </div>
          </>
        )}

        {subMode === 'create' && (
          <form onSubmit={(e) => void handleCreateRoom(e)} className="space-y-3.5">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-amber-100/85">თქვენი სახელი</span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="მაგ: დავითი"
                className="h-10 w-full rounded-lg border border-amber-200/20 bg-[#070a12] px-3 text-sm text-white focus:border-amber-300/60 focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-amber-100/85">ოთახის სათაური</span>
              <input
                type="text"
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                placeholder={`${passageContext.folioLabel} — საერთო სწავლა`}
                className="h-10 w-full rounded-lg border border-amber-200/20 bg-[#070a12] px-3 text-sm text-white focus:border-amber-300/60 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 text-xs">
                <span className="font-medium text-amber-100/85">ხილვადობა</span>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#070a12] p-1 border border-amber-200/15">
                  <button
                    type="button"
                    onClick={() => setVisibility('public')}
                    className={`h-8 rounded-md text-xs font-medium cursor-pointer ${
                      visibility === 'public'
                        ? 'bg-amber-400/25 text-amber-100'
                        : 'text-amber-100/65'
                    }`}
                  >
                    საჯარო
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('private')}
                    className={`h-8 rounded-md text-xs font-medium cursor-pointer ${
                      visibility === 'private'
                        ? 'bg-amber-400/25 text-amber-100'
                        : 'text-amber-100/65'
                    }`}
                  >
                    ბმულით
                  </button>
                </div>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-amber-100/85">სწავლის დონე</span>
                <select
                  value={studyLevel}
                  onChange={(e) => setStudyLevel(e.target.value as ChavrutaStudyLevel)}
                  className="h-10 w-full rounded-lg border border-amber-200/20 bg-[#070a12] px-3 text-xs text-white focus:border-amber-300/60 focus:outline-none"
                >
                  {CHAVRUTA_STUDY_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {getChavrutaStudyLevelMeta(lvl, activeLang).label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-2 border-t border-amber-200/12 pt-3 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>მონაწილეებს შეუძლიათ მიკროფონის თავისუფლად ჩართვა</span>
                <input
                  type="checkbox"
                  checked={allowSelfUnmute}
                  onChange={(e) => setAllowSelfUnmute(e.target.checked)}
                  className="h-4 w-4 accent-amber-400"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>მონაწილეებს შეუძლიათ კითხვის დასმა AI რაბისთვის</span>
                <input
                  type="checkbox"
                  checked={allowAskRabbi}
                  onChange={(e) => setAllowAskRabbi(e.target.checked)}
                  className="h-4 w-4 accent-amber-400"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={busySubmit}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 text-xs font-semibold text-stone-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
              >
                {busySubmit && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>ოთახის შექმნა და შესვლა</span>
              </button>
            </div>
          </form>
        )}

        {subMode === 'prejoin' && (
          <form onSubmit={(e) => void handleEnterByCode(e)} className="space-y-4">
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-amber-200/20 bg-[#0d1322]">
              {prejoinCamOn && prejoinStream ? (
                <video
                  ref={prejoinVideoRef}
                  muted
                  playsInline
                  autoPlay
                  className="h-full w-full object-cover -scale-x-100"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-amber-100/60">
                  <VideoOff className="h-7 w-7 opacity-60" />
                  <span>კამერა გამორთულია</span>
                </div>
              )}
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrejoinMicOn((v) => !v)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border cursor-pointer ${
                    prejoinMicOn
                      ? 'border-amber-300 bg-amber-400/25 text-white'
                      : 'border-white/25 bg-black/70 text-rose-300'
                  }`}
                  aria-label="Toggle microphone before joining"
                >
                  {prejoinMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPrejoinCamOn((v) => !v)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border cursor-pointer ${
                    prejoinCamOn
                      ? 'border-amber-300 bg-amber-400/25 text-white'
                      : 'border-white/25 bg-black/70 text-rose-300'
                  }`}
                  aria-label="Toggle camera before joining"
                >
                  {prejoinCamOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-amber-100/85">თქვენი სახელი</span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="მაგ: იოსები"
                className="h-10 w-full rounded-lg border border-amber-200/20 bg-[#070a12] px-3 text-sm text-white focus:border-amber-300/60 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={busySubmit}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 text-sm font-semibold text-stone-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
            >
              {busySubmit && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>შესვლა ოთახში</span>
            </button>
          </form>
        )}
      </div>
    </section>
  );
};
