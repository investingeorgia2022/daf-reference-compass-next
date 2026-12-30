import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crosshair,
  Crown,
  ExternalLink,
  FileText,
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
  MoreHorizontal,
  Plus,
  RefreshCw,
  Scale,
  Send,
  Settings,
  Share2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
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
  buildRoomBackupInviteUrl,
  buildRoomInviteUrl,
  copyTextToClipboard,
  extractInviteCodeFromInput,
  getConfiguredBackupOrigin,
  sanitizeDisplayName,
  sanitizeRoomTitle,
  type JoinRoomResponse,
  type RoomAdminSummary,
  type RoomPublicSummary,
  type RoomVisibility,
  type SyncedDafState,
} from './roomTypes';
import { RoomVideoTile } from './RoomVideoTile';
import { getChavrutaOptionalAuthHeaders } from './chavrutaAuth';
import {
  ChavrutaRoomSculptedDock,
  type SculptedDockRailItem,
} from './ChavrutaRoomSculptedDock';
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
import { ChavrutaResearchBoardDrawer } from './ChavrutaResearchBoardDrawer';
import { getChavrutaResearchStrings } from './chavrutaResearchI18n';
import { ChavrutaStudyTab } from './ChavrutaStudyTab';
import { ChavrutaVisualStudio } from './ChavrutaVisualStudio';
import { getVisualKindLabel } from './visualTypes';
import { loadDafSyncEnabled, saveDafSyncEnabled } from './contextTextTypes';
import { getTorahAiStrings } from '../torahAi/torahAiI18n';
import { normalizeTorahAiLang } from '../torahAi/torahAiTypes';

const NAME_STORAGE_KEY = 'chavruta-room-display-name-v1';
const OWNED_ROOMS_STORAGE_KEY = 'chavruta-owned-rooms-v1';
const OWNED_ROOM_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface OwnedRoomCredential {
  participantId: string;
  participantToken: string;
  creatorToken?: string;
  isCreator?: boolean;
  inviteCode?: string;
  createdAt: number;
}

function loadOwnedRooms(): Record<string, OwnedRoomCredential> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(OWNED_ROOMS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const cleaned: Record<string, OwnedRoomCredential> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      const participantId = typeof rec['participantId'] === 'string' ? rec['participantId'] : '';
      const participantToken =
        typeof rec['participantToken'] === 'string' ? rec['participantToken'] : '';
      const creatorToken =
        typeof rec['creatorToken'] === 'string' && rec['creatorToken'].trim()
          ? rec['creatorToken'].trim()
          : undefined;
      const isCreator =
        typeof rec['isCreator'] === 'boolean'
          ? rec['isCreator']
          : Boolean(creatorToken);
      const inviteCode =
        typeof rec['inviteCode'] === 'string' && rec['inviteCode'].trim()
          ? rec['inviteCode'].trim().toUpperCase()
          : undefined;
      const createdAt = typeof rec['createdAt'] === 'number' ? rec['createdAt'] : 0;
      if (participantId && participantToken && now - createdAt < OWNED_ROOM_MAX_AGE_MS) {
        cleaned[id] = {
          participantId,
          participantToken,
          ...(creatorToken ? { creatorToken } : {}),
          ...(typeof rec['isCreator'] === 'boolean' ? { isCreator } : {}),
          ...(inviteCode ? { inviteCode } : {}),
          createdAt,
        };
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function saveOwnedRooms(map: Record<string, OwnedRoomCredential>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OWNED_ROOMS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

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

export type MobileRoomPanelMode = 'collapsed' | 'half' | 'full';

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
  mobilePanelMode?: MobileRoomPanelMode;
  onMobilePanelModeChange?: (mode: MobileRoomPanelMode) => void;
}

type LobbySubMode = 'browse' | 'create' | 'prejoin';
type ActiveSideTab = 'none' | 'participants' | 'chat' | 'study';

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
  mobilePanelMode: controlledMobilePanelMode,
  onMobilePanelModeChange,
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
  const [lobbyErrorReason, setLobbyErrorReason] = useState<
    'auth_invalid' | 'schema_missing' | 'unavailable' | null
  >(null);
  const [busySubmit, setBusySubmit] = useState<boolean>(false);
  const [ownedRooms, setOwnedRooms] = useState<Record<string, OwnedRoomCredential>>(() =>
    loadOwnedRooms()
  );
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(null);
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);
  // Admin bulk-delete state (key stays strictly in React memory, never localStorage)
  const [showAdminPanel, setShowAdminPanel] = useState<boolean>(false);
  const [adminKeyInput, setAdminKeyInput] = useState<string>('');
  const [adminBusy, setAdminBusy] = useState<boolean>(false);
  const [adminSummary, setAdminSummary] = useState<RoomAdminSummary | null>(null);
  const [adminConfirmStep, setAdminConfirmStep] = useState<boolean>(false);
  const [adminNotice, setAdminNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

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
  const prejoinStreamRef = useRef<MediaStream | null>(null);
  const prejoinVideoRef = useRef<HTMLVideoElement | null>(null);

  // Active room UI state
  const [layoutMode, setLayoutMode] = useState<'spotlight' | 'gallery'>('gallery');
  const [internalMobilePanelMode, setInternalMobilePanelMode] = useState<MobileRoomPanelMode>('half');
  const mobilePanelMode: MobileRoomPanelMode =
    controlledMobilePanelMode ?? internalMobilePanelMode;
  const setMobilePanelMode = useCallback(
    (next: MobileRoomPanelMode) => {
      setInternalMobilePanelMode(next);
      onMobilePanelModeChange?.(next);
    },
    [onMobilePanelModeChange]
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(mobilePanelMode === 'full');
  const isMobileCollapsed = mobilePanelMode === 'collapsed';
  const [sideTab, setSideTab] = useState<ActiveSideTab>('chat');
  const [showTopDetails, setShowTopDetails] = useState<boolean>(true);
  const [videoCollapsed, setVideoCollapsed] = useState<boolean>(false);
  const [rabbiAvatarCollapsed, setRabbiAvatarCollapsed] = useState<boolean>(false);
  const [sideCollapsed, setSideCollapsed] = useState<boolean>(false);
  const [showHostMenu, setShowHostMenu] = useState<boolean>(false);
  const [showDeviceSettings, setShowDeviceSettings] = useState<boolean>(false);
  const [showGeminiSettings, setShowGeminiSettings] = useState<boolean>(false);
  const [showContextDrawer, setShowContextDrawer] = useState<boolean>(false);
  const [showResearchBoard, setShowResearchBoard] = useState<boolean>(false);
  const [mobileRoomTab, setMobileRoomTab] = useState<'video' | 'chat' | 'participants' | 'study'>('video');
  const [mobileActionsOpen, setMobileActionsOpen] = useState<boolean>(false);
  const [inviteLinkMode, setInviteLinkMode] = useState<'primary' | 'backup'>('primary');
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [dafSyncEnabled, setDafSyncEnabled] = useState<boolean>(() => loadDafSyncEnabled());
  const [chatDraft, setChatDraft] = useState<string>('');
  const [chatTarget, setChatTarget] = useState<'room' | 'rabbi'>('room');
  const [copiedInvite, setCopiedInvite] = useState<'link' | 'backup' | 'code' | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const hostMenuRef = useRef<HTMLDivElement | null>(null);
  const prevChatLenRef = useRef<number>(room.chat.length);
  const autoStartPendingRef = useRef<boolean>(false);

  // Track unread chat messages when user is viewing another mobile tab
  useEffect(() => {
    const nextLen = room.chat.length;
    if (mobileRoomTab === 'chat') {
      setUnreadChatCount(0);
    } else if (nextLen > prevChatLenRef.current) {
      setUnreadChatCount((c) => c + (nextLen - prevChatLenRef.current));
    }
    prevChatLenRef.current = nextLen;
  }, [room.chat.length, mobileRoomTab]);

  // Dismiss mobile actions sheet on Escape
  useEffect(() => {
    if (!mobileActionsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileActionsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileActionsOpen]);

  // Real room elapsed duration timer
  useEffect(() => {
    if (!room.inRoom || !room.roomConnectedAt) {
      setElapsedSeconds(0);
      return;
    }
    const update = () => {
      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - (room.roomConnectedAt ?? Date.now())) / 1000))
      );
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [room.inRoom, room.roomConnectedAt]);

  useEffect(() => {
    if (!showHostMenu) {
      setConfirmDeleteRoomId(null);
      return;
    }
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
    if (
      room.isModerator &&
      passageContext.tractateId &&
      passageContext.dafId &&
      passageContext.folioLabel &&
      (!room.syncedDaf ||
        room.syncedDaf.tractateId !== passageContext.tractateId ||
        room.syncedDaf.dafId !== passageContext.dafId ||
        room.syncedDaf.folioLabel !== passageContext.folioLabel)
    ) {
      room.syncDafToRoom({
        tractateId: passageContext.tractateId,
        dafId: passageContext.dafId,
        folioLabel: passageContext.folioLabel,
      });
    }
    room.startRabbi(
      formatPassageContextText(passageContext),
      userKey,
      passageContext.folioLabel
    );
  }, [room.isModerator, room.startRabbi, room.syncDafToRoom, room.syncedDaf, passageContext]);

  const rabbiAvatarSync = useAvatarSync({
    state: room.rabbi.expression,
    isLive: isRabbiLive,
    active: open && room.inRoom && isRabbiActive && !rabbiAvatarCollapsed,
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
      setShowResearchBoard(false);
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
      setMobilePanelMode(next ? 'full' : 'half');
      onFullWidthChange?.(next);
      return next;
    });
  }, [onFullWidthChange, setMobilePanelMode]);

  const cycleMobilePanelMode = useCallback(() => {
    const next: MobileRoomPanelMode =
      mobilePanelMode === 'collapsed'
        ? 'half'
        : mobilePanelMode === 'half'
          ? 'full'
          : 'collapsed';
    setMobilePanelMode(next);
    const shouldFull = next === 'full';
    setIsFullscreen(shouldFull);
    onFullWidthChange?.(shouldFull);
  }, [mobilePanelMode, onFullWidthChange, setMobilePanelMode]);

  const stopPrejoinPreview = useCallback((): boolean => {
    const active = prejoinStreamRef.current;
    prejoinStreamRef.current = null;
    let stoppedAny = false;
    if (active) {
      for (const t of active.getTracks()) {
        try {
          if (t.readyState === 'live') stoppedAny = true;
          t.stop();
        } catch {
          // ignore
        }
      }
    }
    setPrejoinStream((cur) => {
      if (cur && cur !== active) {
        for (const t of cur.getTracks()) {
          try {
            if (t.readyState === 'live') stoppedAny = true;
            t.stop();
          } catch {
            // ignore
          }
        }
      }
      return null;
    });
    return stoppedAny;
  }, []);

  const stopPrejoinPreviewAndSettle = useCallback(async () => {
    const hadLiveTrack = stopPrejoinPreview();
    if (hadLiveTrack) {
      // Mobile browsers may keep the camera device busy briefly after stopping
      // the lobby preview. Give the OS time to release it before LiveKit reacquires it.
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }, [stopPrejoinPreview]);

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
    if (initialSubMode) setSubMode(initialSubMode);
    if (initialVisibility) setVisibility(initialVisibility);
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
          prejoinStreamRef.current = stream;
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
    setLobbyErrorReason(null);
    try {
      const res = await fetch('/api/talmud/rooms', { cache: 'no-store' });
      const parsed = await readJsonResponseSafe<{
        ok?: boolean;
        code?: string;
        reason?: 'auth_invalid' | 'schema_missing' | 'unavailable';
        rooms?: RoomPublicSummary[];
        livekitConfigured?: boolean;
        roomWsSupported?: boolean;
        message?: string;
      }>(res, s.invalidApiResponse, s.invalidJsonResponse);
      if (!parsed.ok) {
        setLobbyErrorReason('unavailable');
        setLobbyError(parsed.message);
        return;
      }
      const json = parsed.data;
      if (!res.ok || !json.ok) {
        const reason = json.reason;
        if (reason === 'auth_invalid') {
          setLobbyErrorReason('auth_invalid');
          setLobbyError(s.errRoomStorageAuthFailed);
        } else if (reason === 'schema_missing') {
          setLobbyErrorReason('schema_missing');
          setLobbyError(s.errRoomStorageSchemaMissing);
        } else if (
          reason === 'unavailable' ||
          json.code === 'room_store_unavailable' ||
          res.status === 503 ||
          res.status === 502
        ) {
          setLobbyErrorReason('unavailable');
          setLobbyError(s.errRoomStorageUnavailable);
        } else {
          setLobbyErrorReason(null);
          setLobbyError(json.message || s.errRoomStorageUnavailable);
        }
        return;
      }
      setPublicRooms(Array.isArray(json.rooms) ? json.rooms : []);
      setLivekitServerReady(Boolean(json.livekitConfigured));
      setRoomWsSupported(json.roomWsSupported !== false);
    } catch {
      setLobbyErrorReason('unavailable');
      setLobbyError(s.errRoomStorageUnavailable);
    } finally {
      setLoadingRooms(false);
    }
  }, [
    s.errRoomStorageAuthFailed,
    s.errRoomStorageSchemaMissing,
    s.errRoomStorageUnavailable,
    s.invalidApiResponse,
    s.invalidJsonResponse,
  ]);

  useEffect(() => {
    if (!open || room.inRoom) return;
    void fetchPublicRooms();
  }, [open, room.inRoom, fetchPublicRooms]);

  useEffect(() => {
    if (sideTab === 'chat' && !sideCollapsed) {
      chatEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
    }
  }, [room.chat.length, sideTab, sideCollapsed]);

  const raisedHands = useMemo(
    () =>
      room.participants
        .filter((p) => p.handRaisedAt !== null)
        .sort((a, b) => (a.handRaisedAt ?? 0) - (b.handRaisedAt ?? 0)),
    [room.participants]
  );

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
    if (code === 'room_expired' || status === 410) return fallback || s.errRoomStorageUnavailable;
    if (code === 'room_not_found' || status === 404) return fallback || s.invalidInviteCode;
    if (code === 'room_locked' || status === 403) return fallback || s.locked;
    if (code === 'room_full' || status === 409) {
      return fallback || `${CHAVRUTA_ROOM_MAX_PARTICIPANTS}/${CHAVRUTA_ROOM_MAX_PARTICIPANTS}`;
    }
    if (code === 'room_store_unavailable' || status === 503 || status === 502) {
      return s.errRoomStorageUnavailable;
    }
    return fallback || s.errRoomStorageUnavailable;
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeDisplayName(displayName);
    const cleanTitle =
      sanitizeRoomTitle(roomTitle) || s.roomTitlePlaceholder(passageContext.folioLabel);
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
      if (prejoinCamOn) {
        await stopPrejoinPreviewAndSettle();
      } else {
        stopPrejoinPreview();
      }
      if (json.room?.id && json.participantId && json.participantToken) {
        setOwnedRooms((prev) => {
          const next: Record<string, OwnedRoomCredential> = {
            ...prev,
            [json.room.id]: {
              participantId: json.participantId,
              participantToken: json.participantToken,
              creatorToken: json.participantToken,
              isCreator: true,
              inviteCode: (json.inviteCode || '').trim().toUpperCase(),
              createdAt: Date.now(),
            },
          };
          saveOwnedRooms(next);
          return next;
        });
      }
      autoStartPendingRef.current = true;
      await room.enterRoom(json, cleanName, !prejoinMicOn, prejoinCamOn, {
        reclaimToken: json.participantToken,
      });
      setRoomTitle('');
    } catch {
      setLobbyError(s.errRoomStorageUnavailable);
    } finally {
      setBusySubmit(false);
    }
  };

  const handleDeleteRoom = useCallback(
    async (
      targetRoomId: string,
      creds?: { participantId: string; participantToken: string } | null,
      leaveIfActive = false
    ) => {
      const resolved = creds ?? ownedRooms[targetRoomId];
      const deleteToken =
        (resolved as OwnedRoomCredential | undefined)?.creatorToken ?? resolved?.participantToken;
      if (!targetRoomId || !resolved?.participantId || !deleteToken) {
        setLobbyError(s.errRoomStorageUnavailable);
        return;
      }
      setDeletingRoomId(targetRoomId);
      setLobbyError(null);
      try {
        const res = await fetch('/api/talmud/rooms', {
          method: 'DELETE',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${deleteToken}`,
          },
          body: JSON.stringify({
            roomId: targetRoomId,
            participantId: resolved.participantId,
          }),
        });
        if (!res.ok && res.status !== 404) {
          const parsed = await readJsonResponseSafe<{ message?: string }>(
            res,
            s.invalidApiResponse,
            s.invalidJsonResponse
          );
          setLobbyError(
            parsed.ok
              ? parsed.data.message || s.errRoomStorageUnavailable
              : parsed.message
          );
          return;
        }
        setOwnedRooms((prev) => {
          if (!(targetRoomId in prev)) return prev;
          const next = { ...prev };
          delete next[targetRoomId];
          saveOwnedRooms(next);
          return next;
        });
        setPublicRooms((prev) => prev.filter((item) => item.id !== targetRoomId));
        setConfirmDeleteRoomId(null);
        setShowHostMenu(false);
        if (leaveIfActive) {
          setIsFullscreen(false);
          onFullWidthChange?.(false);
          await room.leaveRoom();
        }
      } catch {
        setLobbyError(s.errRoomStorageUnavailable);
      } finally {
        setDeletingRoomId(null);
      }
    },
    [
      onFullWidthChange,
      ownedRooms,
      room,
      s.errRoomStorageUnavailable,
      s.invalidApiResponse,
      s.invalidJsonResponse,
    ]
  );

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
      const normalizedTarget = targetCode.trim().toUpperCase();
      const matchedEntry =
        (ownedRooms[targetCode] ? ([targetCode, ownedRooms[targetCode]!] as const) : undefined) ??
        Object.entries(ownedRooms).find(
          ([roomId, entry]) =>
            roomId.toLowerCase() === targetCode.toLowerCase() ||
            (entry.inviteCode && entry.inviteCode.toUpperCase() === normalizedTarget)
        );
      const matchedOwned = matchedEntry?.[1];
      const reclaimToken =
        matchedOwned?.creatorToken ??
        (matchedOwned?.isCreator !== false ? matchedOwned?.participantToken : undefined);
      const authHeaders = await getChavrutaOptionalAuthHeaders();
      const res = await fetch('/api/talmud/rooms-join', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          roomIdOrCode: targetCode,
          displayName: cleanName,
          ...(reclaimToken ? { reclaimToken } : {}),
          ...(matchedOwned?.participantId && matchedOwned?.participantToken
            ? {
                resumeParticipantId: matchedOwned.participantId,
                resumeToken: matchedOwned.participantToken,
              }
            : {}),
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
      if (prejoinCamOn) {
        await stopPrejoinPreviewAndSettle();
      } else {
        stopPrejoinPreview();
      }
      if (json.room?.id && json.participantId && json.participantToken) {
        setOwnedRooms((prev) => {
          const existing = prev[json.room.id] ?? matchedOwned;
          const preservedCreatorToken =
            existing?.creatorToken ??
            (existing?.isCreator !== false ? existing?.participantToken : undefined);
          const next: Record<string, OwnedRoomCredential> = {
            ...prev,
            [json.room.id]: {
              participantId: json.participantId,
              participantToken: json.participantToken,
              ...(preservedCreatorToken ? { creatorToken: preservedCreatorToken } : {}),
              isCreator: Boolean(preservedCreatorToken) || existing?.isCreator === true,
              inviteCode: (json.inviteCode || existing?.inviteCode || '').trim().toUpperCase(),
              createdAt: existing?.createdAt ?? Date.now(),
            },
          };
          saveOwnedRooms(next);
          return next;
        });
      }
      // On rejoin (including creator rejoin), keep AI Rabbi in manual standby until host clicks Start
      autoStartPendingRef.current = false;
      await room.enterRoom(
        json,
        cleanName,
        !prejoinMicOn,
        prejoinCamOn,
        reclaimToken ? { reclaimToken } : undefined
      );
    } catch {
      setLobbyError(s.errRoomStorageUnavailable);
    } finally {
      setBusySubmit(false);
    }
  };

  const closeAdminPanel = useCallback(() => {
    setShowAdminPanel(false);
    setAdminKeyInput('');
    setAdminConfirmStep(false);
    setAdminNotice(null);
    setAdminSummary(null);
  }, []);

  const handleAdminAction = useCallback(
    async (action: 'summary' | 'delete_all') => {
      const trimmedKey = adminKeyInput.trim();
      if (!trimmedKey) {
        setAdminNotice({ kind: 'error', text: s.adminInvalidKey });
        return;
      }
      if (action === 'delete_all' && !adminConfirmStep) {
        setAdminConfirmStep(true);
        setAdminNotice(null);
        return;
      }
      setAdminBusy(true);
      setAdminNotice(null);
      try {
        const res = await fetch('/api/talmud/rooms-admin', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${trimmedKey}`,
          },
          body: JSON.stringify(
            action === 'delete_all'
              ? { action: 'delete_all', confirm: 'DELETE_ALL_ROOMS' }
              : { action: 'summary' }
          ),
        });
        const parsed = await readJsonResponseSafe<{
          ok?: boolean;
          code?: string;
          message?: string;
          summary?: RoomAdminSummary;
          deletedCount?: number;
        }>(res, s.invalidApiResponse, s.invalidJsonResponse);
        if (!parsed.ok) {
          setAdminNotice({ kind: 'error', text: parsed.message });
          return;
        }
        const data = parsed.data;
        if (!res.ok || !data.ok) {
          const msg =
            data.code === 'admin_not_configured'
              ? s.adminNotConfigured
              : data.code === 'unauthorized'
                ? s.adminInvalidKey
                : data.message || s.errRoomStorageUnavailable;
          setAdminNotice({ kind: 'error', text: msg });
          setAdminConfirmStep(false);
          return;
        }
        if (action === 'summary' && data.summary) {
          setAdminSummary(data.summary);
          setAdminConfirmStep(false);
        } else if (action === 'delete_all') {
          const count = typeof data.deletedCount === 'number' ? data.deletedCount : 0;
          setOwnedRooms({});
          saveOwnedRooms({});
          setPublicRooms([]);
          setAdminSummary({ total: 0, publicCount: 0, privateCount: 0, expiredCount: 0 });
          setAdminConfirmStep(false);
          setAdminNotice({ kind: 'ok', text: s.adminDeletedResult(count) });
          void fetchPublicRooms();
        }
      } catch {
        setAdminNotice({ kind: 'error', text: s.errRoomStorageUnavailable });
      } finally {
        setAdminBusy(false);
      }
    },
    [
      adminConfirmStep,
      adminKeyInput,
      fetchPublicRooms,
      s.adminDeletedResult,
      s.adminInvalidKey,
      s.adminNotConfigured,
      s.errRoomStorageUnavailable,
      s.invalidApiResponse,
      s.invalidJsonResponse,
    ]
  );

  const handleCopyInviteLink = useCallback(
    async (modeOverride?: 'primary' | 'backup') => {
      const code = room.roomMeta?.inviteCode;
      if (!code) return;
      const mode = modeOverride ?? inviteLinkMode;
      const url = mode === 'backup' ? buildRoomBackupInviteUrl(code) : buildRoomInviteUrl(code);
      await copyTextToClipboard(url);
      setCopiedInvite(mode === 'backup' ? 'backup' : 'link');
      window.setTimeout(
        () =>
          setCopiedInvite((cur) =>
            cur === (mode === 'backup' ? 'backup' : 'link') ? null : cur
          ),
        2200
      );
    },
    [inviteLinkMode, room.roomMeta?.inviteCode]
  );

  const handleCopyInviteCode = useCallback(async () => {
    const code = room.roomMeta?.inviteCode;
    if (!code) return;
    await copyTextToClipboard(code);
    setCopiedInvite('code');
    window.setTimeout(() => setCopiedInvite((cur) => (cur === 'code' ? null : cur)), 2200);
  }, [room.roomMeta?.inviteCode]);

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleShareInviteLink = useCallback(
    async (modeOverride?: 'primary' | 'backup') => {
      const code = room.roomMeta?.inviteCode;
      if (!code) return;
      const mode = modeOverride ?? inviteLinkMode;
      const url = mode === 'backup' ? buildRoomBackupInviteUrl(code) : buildRoomInviteUrl(code);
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
      await handleCopyInviteLink(mode);
    },
    [
      canNativeShare,
      handleCopyInviteLink,
      inviteLinkMode,
      room.roomMeta?.inviteCode,
      room.roomMeta?.title,
      s.inviteCodeLabel,
      s.studyRoomTitle,
    ]
  );

  const backupOrigin = getConfiguredBackupOrigin();
  const isOnBackupOrigin =
    typeof window !== 'undefined' && window.location.origin === backupOrigin;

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
    typeof window !== 'undefined'
      ? window.isSecureContext || window.location.protocol === 'https:'
      : true;

  // =========================================================================
  // VIEW 1: ACTIVE STUDY ROOM (Obsidian & Gold + Sculpted Globe Dock)
  // =========================================================================
  if (room.inRoom && room.roomMeta) {
    const rabbiMeta = RABBI_STATE_META[room.rabbi.expression];
    const hasFloor = room.rabbi.floorParticipantId === room.selfId;
    const isRabbiMissingKey =
      room.rabbi.status === 'error' &&
      (room.rabbi.errorCode === 'missing_api_key' || room.rabbi.errorCode === 'user_key_failed');

    const statusDotColor =
      room.connectionStatus === 'connected'
        ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
        : room.connectionStatus === 'connecting' || room.connectionStatus === 'reconnecting'
          ? 'bg-amber-400 animate-pulse'
          : room.connectionStatus === 'error'
            ? 'bg-rose-400'
            : 'bg-stone-500';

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
              : s.disconnected;

    const dafSyncedWithHost =
      room.syncedDaf &&
      room.syncedDaf.tractateId === passageContext.tractateId &&
      room.syncedDaf.dafId === passageContext.dafId;

    const livekitBadgeState = room.livekitConnected
      ? 'connected'
      : room.livekitConnecting
        ? 'connecting'
        : 'unavailable';

    // All remaining buttons scroll smoothly inside the recessed obsidian-gold groove!
    const railItems: SculptedDockRailItem[] = [
      {
        id: 'camera',
        icon: room.isCameraOn ? (
          <Video className="h-3 w-3 text-[#F6EFE0]" />
        ) : (
          <VideoOff className="h-3 w-3 text-rose-300" />
        ),
        label: s.camera,
        active: room.isCameraOn,
        ariaPressed: room.isCameraOn,
        title: room.isCameraOn ? s.cameraOn : s.cameraOff,
        onClick: () => void room.toggleCamera(),
        chevronAriaLabel: s.cameraDevice,
        onChevronClick: () => openDeviceSettingsModal(),
      },
      {
        id: 'mic',
        icon: room.isMicOn ? (
          <Mic className="h-3 w-3 text-[#F6EFE0]" />
        ) : (
          <MicOff className="h-3 w-3 text-rose-300" />
        ),
        label: s.mic,
        active: room.isMicOn,
        ariaPressed: room.isMicOn,
        title: room.isMicOn ? s.micOn : s.micOff,
        onClick: () => void room.toggleMic(),
        chevronAriaLabel: s.micDevice,
        onChevronClick: () => openDeviceSettingsModal(),
      },
      ...(room.isModerator
        ? [
            {
              id: 'host-controls',
              dataTestId: 'chavruta-host-menu-btn',
              icon: <SlidersHorizontal className="h-3 w-3 text-[#DEC078]" />,
              label: s.hostControls,
              active: showHostMenu,
              ariaHasPopup: 'menu' as const,
              ariaExpanded: showHostMenu,
              onClick: () => setShowHostMenu((v) => !v),
            },
          ]
        : []),
      {
        id: 'screen-share',
        dataTestId: 'chavruta-room-screen-share-btn',
        icon: room.isScreenSharing ? (
          <MonitorOff className="h-3 w-3 text-[#F6EFE0]" />
        ) : (
          <MonitorUp className="h-3 w-3 text-[#DEC078]" />
        ),
        label: room.isScreenSharing ? s.stopScreenShare : s.shareScreen,
        active: room.isScreenSharing,
        disabled: !room.isScreenSharing && !room.canShareScreen,
        ariaPressed: room.isScreenSharing,
        title: room.isScreenSharing
          ? s.stopScreenShare
          : !room.canShareScreen
            ? s.errHostBlockedScreenShare
            : s.shareScreen,
        onClick: () => void room.toggleScreenShare(),
      },
      {
        id: 'participants',
        icon: <Users className="h-3 w-3 text-[#DEC078]" />,
        label: s.participants,
        active: sideTab === 'participants' && !sideCollapsed,
        badge: room.participants.length,
        onClick: () => {
          if (sideTab === 'participants' && !sideCollapsed) {
            setSideCollapsed(true);
          } else {
            setSideTab('participants');
            setSideCollapsed(false);
          }
        },
      },
      {
        id: 'chat',
        icon: <MessageSquareText className="h-3 w-3 text-[#DEC078]" />,
        label: s.chat,
        active: sideTab === 'chat' && !sideCollapsed,
        onClick: () => {
          if (sideTab === 'chat' && !sideCollapsed) {
            setSideCollapsed(true);
          } else {
            setSideTab('chat');
            setSideCollapsed(false);
          }
        },
      },
      {
        id: 'daf-sync',
        dataTestId: 'chavruta-room-daf-sync-toggle',
        icon: <Crosshair className="h-3 w-3 text-[#DEC078]" />,
        label: s.whiteboard,
        active: dafSyncEnabled,
        ariaPressed: dafSyncEnabled,
        title: dafSyncEnabled ? s.dafSyncOn : s.dafSyncOff,
        onClick: () => {
          setDafSyncEnabled((prev) => {
            const next = !prev;
            saveDafSyncEnabled(next);
            return next;
          });
        },
      },
      {
        id: 'sources',
        dataTestId: 'chavruta-room-context-btn',
        icon: <FileText className="h-3 w-3 text-[#DEC078]" />,
        label: s.sources,
        active: showContextDrawer || room.attachedContexts.length > 0,
        ariaPressed: showContextDrawer,
        badge: room.attachedContexts.length > 0 ? room.attachedContexts.length : null,
        onClick: () => setShowContextDrawer(true),
      },
      {
        id: 'research',
        dataTestId: 'chavruta-room-research-btn',
        icon: <Scale className="h-3 w-3 text-[#DEC078]" />,
        label: getChavrutaResearchStrings(normalizeTorahAiLang(activeLang)).toggleLabel,
        active: showResearchBoard || Boolean(room.researchSession?.sources.length),
        ariaPressed: showResearchBoard,
        badge: room.researchSession?.sources.length ? room.researchSession.sources.length : null,
        onClick: () => setShowResearchBoard(true),
      },
      {
        id: 'visual',
        dataTestId: 'chavruta-room-visual-btn',
        icon: <ImageIcon className="h-3 w-3 text-[#DEC078]" />,
        label: s.visualStudio,
        active: room.visualOpen || room.visualHistory.length > 0,
        ariaPressed: room.visualOpen,
        badge: room.visualHistory.length > 0 ? room.visualHistory.length : null,
        onClick: () => room.openVisualStudio(),
      },
      {
        id: 'invite',
        icon:
          copiedInvite === 'link' ? (
            <Check className="h-3 w-3 text-emerald-300" />
          ) : (
            <Link2 className="h-3 w-3 text-[#DEC078]" />
          ),
        label: copiedInvite === 'link' ? s.linkCopied : s.inviteLink,
        active: copiedInvite === 'link',
        title: s.copyInviteLink,
        onClick: () => void handleCopyInviteLink(),
      },
      {
        id: 'settings',
        dataTestId: 'chavruta-room-settings-btn',
        icon: <Settings className="h-3 w-3 text-[#DEC078]" />,
        label: s.settings,
        active: showDeviceSettings,
        ariaHasPopup: 'dialog',
        onClick: openDeviceSettingsModal,
      },
    ];

    const activeRoomId = room.roomMeta.id;
    const isConfirmingActiveDelete = confirmDeleteRoomId === activeRoomId;
    const isDeletingActiveRoom = deletingRoomId === activeRoomId;

    const hostMenuElement =
      room.isModerator && showHostMenu ? (
        <div
          ref={hostMenuRef}
          role="menu"
          data-testid="chavruta-host-menu"
          aria-label={s.hostControls}
          dir={isRtl ? 'rtl' : 'ltr'}
          className="absolute bottom-full left-2 mb-1 z-[450] w-64 max-w-[calc(100vw-24px)] rounded-2xl border border-[#C69E4B]/55 bg-[#12151B]/96 p-2.5 shadow-[0_18px_46px_rgba(0,0,0,0.85),0_0_18px_rgba(198,158,75,0.2)] backdrop-blur-2xl space-y-1 text-[11.5px] text-[#F6EFE0]"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              room.hostMuteAll();
              setShowHostMenu(false);
            }}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start hover:bg-[#C69E4B]/15 cursor-pointer"
          >
            <VolumeX className="h-4 w-4 text-rose-300 shrink-0" />
            <span>{s.muteAll}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => room.hostUpdateSettings({ isLocked: !room.settings.isLocked })}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start hover:bg-[#C69E4B]/15 cursor-pointer"
          >
            {room.settings.isLocked ? (
              <Unlock className="h-4 w-4 text-emerald-300 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 text-[#DEC078] shrink-0" />
            )}
            <span>{room.settings.isLocked ? s.unlockRoom : s.lockRoom}</span>
          </button>
          <label className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 hover:bg-white/[0.05] cursor-pointer">
            <span>{s.allowSelfUnmuteLabel}</span>
            <input
              type="checkbox"
              checked={room.settings.allowSelfUnmute}
              onChange={(e) => room.hostUpdateSettings({ allowSelfUnmute: e.target.checked })}
              className="accent-[#C69E4B]"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 hover:bg-white/[0.05] cursor-pointer">
            <span>{s.allowAskRabbiLabel}</span>
            <input
              type="checkbox"
              checked={room.settings.allowParticipantAskRabbi}
              onChange={(e) =>
                room.hostUpdateSettings({ allowParticipantAskRabbi: e.target.checked })
              }
              className="accent-[#C69E4B]"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 hover:bg-white/[0.05] cursor-pointer">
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
              className="accent-[#C69E4B]"
            />
          </label>
          {room.isModerator && (
            <div className="border-t border-[#C69E4B]/20 pt-1.5 mt-1">
              <button
                type="button"
                role="menuitem"
                data-testid="chavruta-host-delete-room-btn"
                disabled={isDeletingActiveRoom}
                onClick={() => {
                  if (!isConfirmingActiveDelete) {
                    setConfirmDeleteRoomId(activeRoomId);
                    return;
                  }
                  void handleDeleteRoom(
                    activeRoomId,
                    room.credentials
                      ? {
                          participantId: room.credentials.participantId,
                          participantToken: room.credentials.participantToken,
                        }
                      : null,
                    true
                  );
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start font-medium cursor-pointer disabled:opacity-50 ${
                  isConfirmingActiveDelete
                    ? 'bg-rose-600/35 text-rose-100 border border-rose-400/50'
                    : 'text-rose-300 hover:bg-rose-500/18'
                }`}
              >
                {isDeletingActiveRoom ? (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                ) : (
                  <Trash2 className="h-4 w-4 shrink-0" />
                )}
                <span>{isConfirmingActiveDelete ? s.deleteRoomConfirm : s.deleteRoom}</span>
              </button>
            </div>
          )}
        </div>
      ) : null;

    return (
      <section
        dir={isRtl ? 'rtl' : 'ltr'}
        data-testid="chavruta-group-room-active"
        aria-label={s.studyRoomTitle}
        className={`flex h-full min-h-0 w-full flex-col overflow-hidden bg-[radial-gradient(125%_110%_at_50%_0%,#23262E_0%,#14171D_48%,#090B0E_100%)] text-[#F6EFE0] ${
          isFullscreen
            ? 'fixed inset-0 z-[430] pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]'
            : 'rounded-2xl border border-[#C69E4B]/40 shadow-[0_20px_54px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(228,207,163,0.22)]'
        }`}
      >
        {/* MOBILE CLEAN SINGLE-LINE HEADER (< lg) */}
        <div
          data-testid="chavruta-mobile-header"
          data-mobile-panel-mode={mobilePanelMode}
          className={`flex lg:hidden shrink-0 items-center justify-between gap-2 border-[#C69E4B]/22 bg-[#12141A]/96 px-3 min-h-[48px] ${
            isMobileCollapsed ? 'border-b-0' : 'border-b'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2 text-[13px]">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${statusDotColor}`}
              title={statusLabel}
              aria-label={statusLabel}
            />
            <span className="truncate font-semibold text-[#F6EFE0]">
              {room.roomMeta.title}
            </span>
            {room.settings.isLocked && (
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#DEC078]" aria-label={s.locked} />
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span
              aria-label="Room duration"
              className="font-mono text-[12px] text-[#DFC27C] tabular-nums"
            >
              {formatRoomDuration(elapsedSeconds)}
            </span>
            <button
              type="button"
              data-testid="chavruta-mobile-panel-size-btn"
              onClick={cycleMobilePanelMode}
              title={
                mobilePanelMode === 'collapsed'
                  ? `${s.cyclePanelSize}: ${s.panelModeHalf}`
                  : mobilePanelMode === 'half'
                    ? `${s.cyclePanelSize}: ${s.panelModeFull}`
                    : `${s.cyclePanelSize}: ${s.panelModeCollapsed}`
              }
              aria-label={
                mobilePanelMode === 'collapsed'
                  ? `${s.cyclePanelSize}: ${s.panelModeHalf}`
                  : mobilePanelMode === 'half'
                    ? `${s.cyclePanelSize}: ${s.panelModeFull}`
                    : `${s.cyclePanelSize}: ${s.panelModeCollapsed}`
              }
              aria-pressed={mobilePanelMode !== 'half'}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#C69E4B]/35 bg-[#1B1E26] text-[#E4CFA3] hover:border-[#C69E4B]/65 cursor-pointer"
            >
              {mobilePanelMode === 'collapsed' ? (
                <ChevronUp className="h-5 w-5" aria-hidden="true" />
              ) : mobilePanelMode === 'half' ? (
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              data-testid="chavruta-mobile-actions-btn"
              onClick={() => setMobileActionsOpen(true)}
              aria-label={s.moreActions}
              aria-expanded={mobileActionsOpen}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#C69E4B]/30 bg-[#1B1E26] text-[#E4CFA3] hover:border-[#C69E4B]/60 cursor-pointer"
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* MOBILE FOCUSED TAB SWITCHER (< lg) */}
        <nav
          data-testid="chavruta-mobile-tabs"
          aria-label={s.studyRoomTitle}
          className={`${isMobileCollapsed ? 'hidden' : 'grid lg:hidden'} shrink-0 grid-cols-4 border-b border-[#C69E4B]/20 bg-[#0E1015]/95 px-2 py-1 gap-1`}
        >
          <button
            type="button"
            data-testid="chavruta-mobile-tab-video"
            aria-pressed={mobileRoomTab === 'video'}
            onClick={() => {
              setMobileRoomTab('video');
              setVideoCollapsed(false);
            }}
            className={`min-h-[44px] rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mobileRoomTab === 'video'
                ? 'bg-[#C69E4B]/22 text-[#FFF6DC] border border-[#C69E4B]/50'
                : 'text-[#B7B0A1] hover:text-[#E4CFA3] border border-transparent'
            }`}
          >
            {s.videoTab}
          </button>
          <button
            type="button"
            data-testid="chavruta-mobile-tab-chat"
            aria-pressed={mobileRoomTab === 'chat'}
            onClick={() => {
              setMobileRoomTab('chat');
              setSideTab('chat');
              setSideCollapsed(false);
              setUnreadChatCount(0);
            }}
            className={`min-h-[44px] rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
              mobileRoomTab === 'chat'
                ? 'bg-[#C69E4B]/22 text-[#FFF6DC] border border-[#C69E4B]/50'
                : 'text-[#B7B0A1] hover:text-[#E4CFA3] border border-transparent'
            }`}
          >
            <span>{s.chatTab}</span>
            {unreadChatCount > 0 && mobileRoomTab !== 'chat' && (
              <span className="font-mono text-[10.5px] text-[#E4CFA3] tabular-nums">
                ({unreadChatCount})
              </span>
            )}
          </button>
          <button
            type="button"
            data-testid="chavruta-mobile-tab-participants"
            aria-pressed={mobileRoomTab === 'participants'}
            onClick={() => {
              setMobileRoomTab('participants');
              setSideTab('participants');
              setSideCollapsed(false);
            }}
            className={`min-h-[44px] rounded-lg text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              mobileRoomTab === 'participants'
                ? 'bg-[#C69E4B]/22 text-[#FFF6DC] border border-[#C69E4B]/50'
                : 'text-[#B7B0A1] hover:text-[#E4CFA3] border border-transparent'
            }`}
          >
            {s.participantsTab} ({room.participants.length})
          </button>
          <button
            type="button"
            data-testid="chavruta-mobile-tab-study"
            aria-pressed={mobileRoomTab === 'study'}
            onClick={() => {
              setMobileRoomTab('study');
              setSideTab('study');
              setSideCollapsed(false);
            }}
            className={`min-h-[44px] rounded-lg text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mobileRoomTab === 'study'
                ? 'bg-[#C69E4B]/22 text-[#FFF6DC] border border-[#C69E4B]/50'
                : 'text-[#B7B0A1] hover:text-[#E4CFA3] border border-transparent'
            }`}
          >
            {getTorahAiStrings(normalizeTorahAiLang(activeLang)).chavrutaStudyTab}
          </button>
        </nav>

        {/* DESKTOP ULTRA-COMPACT SINGLE-LINE TOP BAR (lg+) */}
        <header className="hidden lg:flex shrink-0 items-center justify-between gap-1.5 border-b border-[#C69E4B]/25 bg-[#12141A]/95 px-2 py-1 min-h-[34px]">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px]">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#C69E4B]/30 bg-[#1B1E26] px-2 py-0.5 text-[10px] font-medium text-[#E4CFA3]">
              <span className={`h-1.5 w-1.5 rounded-full ${statusDotColor}`} aria-hidden="true" />
              <span className="hidden xs:inline sm:inline">{statusLabel}</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-medium text-[#DFC27C] tabular-nums">
              <Users className="h-3 w-3 text-[#C69E4B]" aria-hidden="true" />
              <span>{room.participants.length}</span>
            </span>
            <span className="text-[#C69E4B]/30" aria-hidden="true">·</span>
            <span className="truncate max-w-[140px] sm:max-w-[210px] font-semibold text-[#F6EFE0]">
              {room.roomMeta.title}
            </span>
            {room.settings.isLocked && (
              <Lock className="h-3 w-3 shrink-0 text-[#DEC078]" aria-label={s.locked} />
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <span
              aria-label="Room duration"
              className="inline-flex h-6 items-center gap-1 rounded-full border border-[#C69E4B]/25 bg-[#181B22] px-2 font-mono text-[10px] font-medium text-[#E4CFA3] tabular-nums"
            >
              <Clock className="h-2.5 w-2.5 text-[#C69E4B]" aria-hidden="true" />
              <span>{formatRoomDuration(elapsedSeconds)}</span>
            </span>
            <button
              type="button"
              data-testid="chavruta-room-copy-invite-link-btn"
              onClick={() => void handleCopyInviteLink()}
              title={`${s.copyInviteLink}: ${buildRoomInviteUrl(room.roomMeta.inviteCode)}`}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-[#C69E4B]/40 bg-[#C69E4B]/18 px-2 text-[10px] font-semibold text-[#E4CFA3] hover:bg-[#C69E4B]/30 whitespace-nowrap cursor-pointer"
            >
              {copiedInvite === 'link' ? (
                <Check className="h-2.5 w-2.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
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
              className="hidden md:inline-flex h-6 items-center gap-1 rounded-full border border-[#C69E4B]/25 bg-[#181B22] px-2 text-[9.5px] font-mono text-[#DFC27C] hover:border-[#C69E4B]/55 whitespace-nowrap cursor-pointer"
            >
              {copiedInvite === 'code' ? (
                <Check className="h-2.5 w-2.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-2.5 w-2.5" aria-hidden="true" />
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
                className="flex h-6 w-6 items-center justify-center rounded-full border border-[#C69E4B]/25 bg-[#181B22] text-[#DFC27C] hover:border-[#C69E4B]/55 cursor-pointer"
              >
                <Share2 className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === 'spotlight' ? 'gallery' : 'spotlight'))}
              title={layoutMode === 'spotlight' ? s.layoutGallery : s.layoutSpotlight}
              aria-label={layoutMode === 'spotlight' ? s.layoutGallery : s.layoutSpotlight}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[#C69E4B]/25 bg-[#181B22] text-[#DFC27C] hover:border-[#C69E4B]/55 cursor-pointer"
            >
              <LayoutGrid className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? s.exitFullscreen : s.enterFullscreen}
              aria-label={isFullscreen ? s.exitFullscreen : s.enterFullscreen}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[#C69E4B]/25 bg-[#181B22] text-[#DFC27C] hover:border-[#C69E4B]/55 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              data-testid="chavruta-toggle-details-strip"
              onClick={() => setShowTopDetails((v) => !v)}
              aria-expanded={showTopDetails}
              title={showTopDetails ? `${s.collapse}: ${s.toggleDetailsStrip}` : `${s.expand}: ${s.toggleDetailsStrip}`}
              aria-label={showTopDetails ? s.collapse : s.expand}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-[#C69E4B]/30 bg-[#181B22] text-[#E4CFA3] hover:border-[#C69E4B]/60 cursor-pointer"
            >
              {showTopDetails ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* COMBINED ULTRA-SLIM SYNCED DAF + AI RABBI BAR (Desktop lg+ only — mobile moves these to ⋯ sheet & dock) */}
        {showTopDetails && (
          <div
            data-testid="chavruta-top-details-strip"
            className="hidden lg:flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[#C69E4B]/18 bg-[#151820]/90 px-2.5 py-1 text-[10.5px]"
          >
            {/* Synced Daf compact segment */}
            {room.syncedDaf && (
              <div className="flex min-w-0 items-center gap-1.5 text-[#DFC27C]">
                <BookOpen className="h-3 w-3 shrink-0 text-[#C69E4B]" aria-hidden="true" />
                <span className="truncate">
                  <strong className="font-semibold text-[#F6EFE0]">
                    {room.syncedDaf.folioLabel}
                  </strong>
                  {!room.isModerator && (
                    <span className="hidden sm:inline text-[#B7B0A1]">
                      {' '}
                      · {room.syncedDaf.updatedByName}
                    </span>
                  )}
                </span>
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
                    className="inline-flex h-5 items-center rounded-full border border-[#C69E4B]/45 bg-[#C69E4B]/18 px-2 text-[9.5px] font-semibold text-[#E4CFA3] hover:bg-[#C69E4B]/30 whitespace-nowrap cursor-pointer"
                  >
                    {s.syncMyDaf}
                  </button>
                ) : !room.followHost || !dafSyncedWithHost ? (
                  <button
                    type="button"
                    onClick={() => {
                      room.setFollowHost(true);
                      if (room.syncedDaf) onRequestDafJump?.(room.syncedDaf);
                    }}
                    className="inline-flex h-5 items-center rounded-full border border-[#C69E4B]/50 bg-[#C69E4B]/25 px-2 text-[9.5px] font-semibold text-[#FFF6DC] whitespace-nowrap cursor-pointer"
                  >
                    {s.returnToHost}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => room.setFollowHost(false)}
                    className="text-[9.5px] text-[#B7B0A1] hover:text-[#F6EFE0] whitespace-nowrap cursor-pointer"
                  >
                    {s.followingHost}
                  </button>
                )}
              </div>
            )}

            {/* AI Rabbi compact inline segment */}
            <div className="flex min-w-0 items-center gap-1.5 ms-auto">
              <Sparkles
                className={`h-3 w-3 shrink-0 ${isRabbiLive ? 'text-[#E4CFA3]' : 'text-[#B7B0A1]/70'}`}
                aria-hidden="true"
              />
              <span className="truncate font-semibold text-[#F6EFE0]">{s.aiRabbi}</span>
              <span
                data-testid="chavruta-room-rabbi-subtitle"
                className={`truncate max-w-[130px] sm:max-w-[175px] text-[9.5px] ${
                  room.rabbi.status === 'error'
                    ? 'text-rose-300'
                    : isRabbiLive
                      ? 'text-emerald-300'
                      : 'text-[#B7B0A1]'
                }`}
              >
                {rabbiSubtitle}
              </span>
              {isRabbiLive && (hasFloor || room.isModerator) && (
                <button
                  type="button"
                  onClick={() => void room.toggleSpeakToRabbi()}
                  className={`inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[9.5px] font-semibold whitespace-nowrap cursor-pointer ${
                    room.isSpeakingToRabbi
                      ? 'border-[#E4CFA3] bg-[#C69E4B]/35 text-[#FFF6DC]'
                      : 'border-[#C69E4B]/35 bg-[#1B1E26] text-[#DFC27C] hover:border-[#C69E4B]/65'
                  }`}
                >
                  {room.isSpeakingToRabbi ? (
                    <Mic className="h-2.5 w-2.5" aria-hidden="true" />
                  ) : (
                    <MicOff className="h-2.5 w-2.5" aria-hidden="true" />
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
                  className="flex h-5 w-5 items-center justify-center rounded-full border border-[#C69E4B]/45 bg-[#1B1E26] text-[#E4CFA3] cursor-pointer"
                >
                  <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                </button>
              )}
              {room.isModerator && (
                <button
                  type="button"
                  data-testid="chavruta-room-gemini-settings-btn"
                  onClick={() => setShowGeminiSettings(true)}
                  title={s.geminiApiKeySettings}
                  aria-label={s.geminiApiKeySettings}
                  className={`inline-flex h-5 items-center gap-1 rounded-full border px-1.5 text-[9.5px] font-medium cursor-pointer ${
                    isRabbiMissingKey
                      ? 'border-amber-300/70 bg-amber-500/25 text-amber-100'
                      : 'border-[#C69E4B]/30 bg-[#1B1E26] text-[#DFC27C] hover:border-[#C69E4B]/60'
                  }`}
                >
                  <KeyRound className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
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
                  className={`inline-flex h-5 items-center rounded-full border px-2 text-[9.5px] font-semibold whitespace-nowrap cursor-pointer ${
                    isRabbiActive
                      ? 'border-rose-400/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                      : 'border-[#C69E4B]/55 bg-[#C69E4B]/22 text-[#F6EFE0] hover:bg-[#C69E4B]/36'
                  }`}
                >
                  {isRabbiActive
                    ? s.rabbiStop
                    : room.rabbi.status === 'error'
                      ? s.rabbiRetry
                      : s.rabbiStart}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Notice Strip */}
        {(room.errorMessage || room.mediaNotice || lobbyError || room.connectionStatus === 'reconnecting') && (() => {
          const isCalmMediaOnly =
            !room.errorMessage &&
            !lobbyError &&
            room.connectionStatus !== 'reconnecting' &&
            Boolean(room.mediaNotice);
          return (
            <div
              role="status"
              data-testid="chavruta-room-notice"
              className={
                isCalmMediaOnly
                  ? `${isMobileCollapsed ? 'hidden lg:flex' : 'flex'} shrink-0 items-center justify-between gap-2 border-b border-[#C69E4B]/25 bg-[#1B1811]/90 px-2.5 py-1 text-[10.5px] text-[#E4CFA3]`
                  : `${isMobileCollapsed ? 'hidden lg:flex' : 'flex'} shrink-0 items-center justify-between gap-2 border-b border-rose-400/35 bg-rose-950/60 px-2.5 py-1 text-[10.5px] text-rose-100`
              }
            >
              <div className="min-w-0 flex-1 break-words space-y-0.5">
                <div>
                  {room.connectionStatus === 'reconnecting'
                    ? s.reconnecting
                    : lobbyError || room.errorMessage || room.mediaNotice}
                </div>
                {room.mediaNotice &&
                  (room.connectionStatus === 'reconnecting' || Boolean(room.errorMessage)) && (
                    <div className="text-[9.5px] text-[#E4CFA3]">{room.mediaNotice}</div>
                  )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 flex-wrap">
                {room.connectionStatus === 'error' && !isOnBackupOrigin && (
                  <a
                    href={buildRoomBackupInviteUrl(room.roomMeta.inviteCode)}
                    rel="noopener noreferrer"
                    data-testid="chavruta-notice-backup-link"
                    className="inline-flex h-6 items-center gap-1 rounded-full border border-amber-300/55 bg-amber-400/20 px-2 text-[10px] font-semibold text-amber-100 hover:bg-amber-400/30 whitespace-nowrap"
                  >
                    <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>{s.backupLink}</span>
                  </a>
                )}
                {(room.connectionStatus === 'error' ||
                  (room.roomMeta.livekitConfigured &&
                    !room.livekitConnected &&
                    !room.livekitConnecting)) && (
                  <button
                    type="button"
                    onClick={room.retryConnection}
                    className="inline-flex h-6 items-center gap-1 rounded-full border border-[#C69E4B]/55 bg-[#C69E4B]/20 px-2 text-[10px] font-semibold text-[#F6EFE0] hover:bg-[#C69E4B]/35 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-2.5 w-2.5" />
                    <span>{s.retry}</span>
                  </button>
                )}
                {room.mediaNotice && (
                  <button
                    type="button"
                    onClick={room.clearMediaNotice}
                    className="shrink-0 text-[#DEC078] hover:text-[#F6EFE0] cursor-pointer"
                    aria-label={s.dismiss}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Visual Explanation Offer Bar */}
        {room.visualOffer && (
          <div
            data-testid="chavruta-room-visual-offer-bar"
            role="region"
            aria-label={s.visualOfferTitle}
            className={`${isMobileCollapsed ? 'hidden lg:flex' : 'flex'} shrink-0 items-center justify-between gap-2 border-b border-[#C69E4B]/30 bg-[#1B1914]/95 px-2.5 py-1 text-[10.5px] text-[#F6EFE0]`}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <ImageIcon className="h-3 w-3 shrink-0 text-[#DEC078]" />
              <span className="truncate font-medium">
                {s.visualOfferTitle} · {getVisualKindLabel(room.visualOffer.kind, activeLang)}: &ldquo;{room.visualOffer.topic}&rdquo;
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-testid="chavruta-room-visual-offer-accept"
                onClick={() => void room.acceptVisualOffer()}
                className="inline-flex h-5 items-center rounded-full border border-[#C69E4B]/60 bg-[#C69E4B]/25 px-2 text-[9.5px] font-semibold text-[#FFF6DC] hover:bg-[#C69E4B]/40 cursor-pointer whitespace-nowrap"
              >
                {s.visualOfferShow}
              </button>
              <button
                type="button"
                data-testid="chavruta-room-visual-offer-dismiss"
                onClick={room.dismissVisualOffer}
                aria-label={s.visualOfferDismiss}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-white/15 text-[#B7B0A1] hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {/* Main Body: Focused Mobile Tabs (< lg) / Side-by-side Split (lg+) */}
        <div className={`${isMobileCollapsed ? 'hidden lg:flex' : 'flex'} min-h-0 flex-1 flex-col lg:flex-row overflow-hidden`}>
          {/* 1. VIDEO / PARTICIPANTS SECTION */}
          <div
            className={`min-h-0 flex-col overflow-hidden transition-all duration-200 ${
              mobileRoomTab === 'video' ? 'flex flex-1' : 'hidden lg:flex'
            } ${videoCollapsed ? 'lg:flex-none lg:shrink-0' : 'lg:flex-1'}`}
          >
            {/* Slim section header with Collapse/Expand toggle (Desktop lg+ only) */}
            <div className="hidden lg:flex shrink-0 items-center justify-between gap-2 border-b border-[#C69E4B]/18 bg-[#121419]/90 px-2.5 py-1 text-[10.5px]">
              <button
                type="button"
                data-testid="chavruta-video-section-toggle"
                onClick={() => setVideoCollapsed((v) => !v)}
                aria-expanded={!videoCollapsed}
                className="flex min-w-0 items-center gap-1.5 font-semibold text-[#E4CFA3] hover:text-[#FFF6DC] cursor-pointer"
              >
                {videoCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#C69E4B]" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#C69E4B]" aria-hidden="true" />
                )}
                <Video className="h-3 w-3 shrink-0 text-[#C69E4B]" aria-hidden="true" />
                <span className="truncate">{s.videoSection}</span>
                <span className="font-mono text-[10px] font-normal text-[#B7B0A1] tabular-nums">
                  ({room.participants.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setVideoCollapsed((v) => !v)}
                className="text-[10px] text-[#B7B0A1] hover:text-[#E4CFA3] whitespace-nowrap cursor-pointer"
              >
                {videoCollapsed ? s.expand : s.collapse}
              </button>
            </div>

            {!videoCollapsed && (
              <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2">
                {/* Collapsible AI Rabbi Avatar Stage (always visible: active stage or compact standby bar) */}
                {isRabbiActive ? (
                  <div className="mx-auto w-full max-w-md overflow-hidden rounded-xl border border-[#C69E4B]/40 bg-[#0B0C0F]">
                    <button
                      type="button"
                      data-testid="chavruta-rabbi-stage-toggle"
                      onClick={() => setRabbiAvatarCollapsed((v) => !v)}
                      aria-expanded={!rabbiAvatarCollapsed}
                      className="flex w-full items-center justify-between gap-2 bg-[#14171D] px-2.5 py-1 text-[10.5px] font-semibold text-[#E4CFA3] hover:bg-[#1A1E26] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Sparkles className="h-3 w-3 shrink-0 text-[#C69E4B]" aria-hidden="true" />
                        <span className="truncate">{s.aiRabbi}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[9.5px] text-[#B7B0A1]">
                        <span>{rabbiAvatarCollapsed ? s.expand : s.collapse}</span>
                        {rabbiAvatarCollapsed ? (
                          <ChevronDown className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <ChevronUp className="h-3 w-3" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                    {!rabbiAvatarCollapsed && (
                      <div
                        data-testid="chavruta-room-rabbi-avatar"
                        className={`relative w-full overflow-hidden bg-[#07090C] ${
                          room.isRabbiSpeaking ? 'shadow-[inset_0_0_24px_rgba(198,158,75,0.28)]' : ''
                        } ${layoutMode === 'spotlight' ? 'h-40 sm:h-48' : 'h-32 sm:h-40'}`}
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
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    data-testid="chavruta-rabbi-standby-card"
                    className="hidden lg:flex mx-auto w-full max-w-md items-center justify-between gap-2 rounded-xl border border-[#C69E4B]/30 bg-[#12151C]/92 px-3 py-1.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#C69E4B]/45 bg-[#1B1F28] text-[#DFC27C]">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[11px] font-semibold text-[#F6EFE0]">
                          {s.aiRabbi}
                        </div>
                        <div className="truncate text-[9.5px] text-[#B7B0A1]">{rabbiSubtitle}</div>
                      </div>
                    </div>
                    {room.isModerator ? (
                      <button
                        type="button"
                        data-testid="chavruta-room-rabbi-standby-start-btn"
                        onClick={startRabbiWithBestKey}
                        className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-[#E4CFA3]/65 bg-[#C69E4B]/28 px-2.5 text-[10px] font-semibold text-[#FFF6DC] hover:bg-[#C69E4B]/42 whitespace-nowrap cursor-pointer"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>{s.rabbiStart}</span>
                      </button>
                    ) : (
                      room.settings.allowParticipantAskRabbi !== false && (
                        <button
                          type="button"
                          onClick={() => {
                            setSideTab('chat');
                            setSideCollapsed(false);
                            setChatTarget('rabbi');
                          }}
                          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-[#C69E4B]/45 bg-[#1B1F28] px-2.5 text-[10px] font-semibold text-[#DFC27C] hover:border-[#C69E4B]/70 whitespace-nowrap cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>{s.chatTargetRabbi}</span>
                        </button>
                      )
                    )}
                  </div>
                )}

                {room.activeScreenSharer ? (
                  <div data-testid="chavruta-screen-share-stage" className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C69E4B]/40 bg-[#181B22] px-2.5 py-1 text-[10.5px] text-[#E4CFA3]">
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
                        <MonitorUp className="h-3.5 w-3.5 shrink-0 text-[#DEC078]" />
                        <span className="truncate">
                          {s.screenShareActive(room.activeScreenSharer.name)}
                        </span>
                        {room.screenShareMode !== 'none' &&
                          room.activeScreenSharer.id === room.selfId && (
                            <span className="rounded-full bg-[#C69E4B]/20 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#E4CFA3]">
                              {room.screenShareMode === 'livekit' ? s.viaLiveKit : s.viaWebRtc}
                            </span>
                          )}
                      </span>
                      {room.activeScreenSharer.id === room.selfId && (
                        <button
                          type="button"
                          onClick={() => void room.stopScreenShare()}
                          className="inline-flex h-5 items-center gap-1 rounded-full border border-rose-400/50 bg-rose-500/20 px-2 text-[9.5px] font-semibold text-rose-100 hover:bg-rose-500/35 cursor-pointer whitespace-nowrap"
                        >
                          <MonitorOff className="h-2.5 w-2.5" />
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
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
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
                            trackVersion={
                              selfTile ? 0 : (room.remoteVideoTrackVersions?.get(p.id) ?? 0)
                            }
                            trackMuted={
                              selfTile
                                ? Boolean(room.localVideoMuted)
                                : Boolean(room.remoteVideoMutedIds?.has(p.id))
                            }
                            compact
                            onClick={
                              room.isModerator ? () => room.hostSetSpotlight(p.id) : undefined
                            }
                          />
                        );
                      })}
                    </div>
                  </div>
                ) : layoutMode === 'spotlight' && spotlightParticipant ? (
                  <div className="flex h-full flex-col gap-2">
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
                        trackVersion={
                          spotlightParticipant.id === room.selfId
                            ? 0
                            : (room.remoteVideoTrackVersions?.get(spotlightParticipant.id) ?? 0)
                        }
                        trackMuted={
                          spotlightParticipant.id === room.selfId
                            ? Boolean(room.localVideoMuted)
                            : Boolean(room.remoteVideoMutedIds?.has(spotlightParticipant.id))
                        }
                        onClick={
                          room.isModerator
                            ? () => room.hostSetSpotlight(spotlightParticipant.id)
                            : undefined
                        }
                      />
                    </div>
                    {room.participants.length > 1 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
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
                                trackVersion={
                                  selfTile ? 0 : (room.remoteVideoTrackVersions?.get(p.id) ?? 0)
                                }
                                trackMuted={
                                  selfTile
                                    ? Boolean(room.localVideoMuted)
                                    : Boolean(room.remoteVideoMutedIds?.has(p.id))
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
                    className={`grid gap-1.5 ${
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
                          trackVersion={
                            selfTile ? 0 : (room.remoteVideoTrackVersions?.get(p.id) ?? 0)
                          }
                          trackMuted={
                            selfTile
                              ? Boolean(room.localVideoMuted)
                              : Boolean(room.remoteVideoMutedIds?.has(p.id))
                          }
                          compact={room.participants.length > 4}
                          onClick={
                            room.isModerator ? () => room.hostSetSpotlight(p.id) : undefined
                          }
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. CHAT / PARTICIPANTS DRAWER (Focused tab on mobile, collapsible side rail on lg+) */}
          {sideTab !== 'none' && (
            <aside
              className={`min-h-0 flex-col border-t-0 lg:border-s border-[#C69E4B]/22 bg-[#101217]/95 transition-all duration-200 ${
                mobileRoomTab === 'chat' || mobileRoomTab === 'participants' || mobileRoomTab === 'study'
                  ? 'flex flex-1'
                  : 'hidden lg:flex'
              } ${
                sideCollapsed
                  ? 'lg:h-auto lg:w-[220px]'
                  : videoCollapsed
                    ? 'lg:flex-1 lg:w-[320px]'
                    : 'lg:h-auto lg:w-[278px]'
              }`}
            >
              <div className="hidden lg:flex shrink-0 items-center overflow-hidden border-b border-[#C69E4B]/18 px-1.5 py-1 gap-1 min-h-[32px]">
                <button
                  type="button"
                  onClick={() => {
                    setSideTab('chat');
                    setSideCollapsed(false);
                  }}
                  title={s.chatTab}
                  className={`inline-flex h-6 shrink-0 items-center justify-center rounded-full border px-2 text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    sideTab === 'chat' && !sideCollapsed
                      ? 'bg-[#C69E4B]/25 border-[#C69E4B]/55 text-[#F6EFE0]'
                      : 'border-transparent text-[#B7B0A1] hover:text-[#E4CFA3]'
                  }`}
                >
                  {s.chatTab}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSideTab('participants');
                    setSideCollapsed(false);
                  }}
                  title={`${s.participantsTab} (${room.participants.length})`}
                  className={`inline-flex h-6 min-w-0 flex-1 items-center justify-center gap-1 overflow-hidden rounded-full border px-2 text-[10.5px] font-semibold whitespace-nowrap tabular-nums cursor-pointer transition-colors ${
                    sideTab === 'participants' && !sideCollapsed
                      ? 'bg-[#C69E4B]/25 border-[#C69E4B]/55 text-[#F6EFE0]'
                      : 'border-transparent text-[#B7B0A1] hover:text-[#E4CFA3]'
                  }`}
                >
                  <span className="truncate">{s.participantsTab}</span>
                  <span className="shrink-0">({room.participants.length})</span>
                </button>
                <button
                  type="button"
                  data-testid="chavruta-side-tab-study"
                  onClick={() => {
                    setSideTab('study');
                    setSideCollapsed(false);
                  }}
                  title={getTorahAiStrings(normalizeTorahAiLang(activeLang)).chavrutaStudyTab}
                  className={`inline-flex h-6 shrink-0 items-center justify-center rounded-full border px-2 text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    sideTab === 'study' && !sideCollapsed
                      ? 'bg-[#C69E4B]/25 border-[#C69E4B]/55 text-[#F6EFE0]'
                      : 'border-transparent text-[#B7B0A1] hover:text-[#E4CFA3]'
                  }`}
                >
                  {getTorahAiStrings(normalizeTorahAiLang(activeLang)).chavrutaStudyTab}
                </button>
                <button
                  type="button"
                  data-testid="chavruta-side-section-toggle"
                  onClick={() => setSideCollapsed((v) => !v)}
                  aria-expanded={!sideCollapsed}
                  title={sideCollapsed ? s.expand : s.collapse}
                  aria-label={sideCollapsed ? s.expand : s.collapse}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#C69E4B]/25 bg-[#181B22] text-[#E4CFA3] hover:border-[#C69E4B]/55 cursor-pointer"
                >
                  {sideCollapsed ? (
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              </div>

              {!sideCollapsed &&
                (sideTab === 'study' ? (
                  <ChavrutaStudyTab
                    lang={normalizeTorahAiLang(activeLang)}
                    roomId={room.roomMeta.id}
                    roomTitle={room.roomMeta.title}
                    inviteCode={room.roomMeta.inviteCode}
                    folioLabel={passageContext.folioLabel}
                    topicContext={formatPassageContextText(passageContext)}
                    participantName={sanitizeDisplayName(displayName)}
                    roomChat={room.chat.map((m) => ({
                      id: m.id,
                      senderName: m.senderName,
                      kind: m.kind,
                      text: m.text,
                      ...(typeof m.timestamp === 'number'
                        ? { createdAt: new Date(m.timestamp).toISOString() }
                        : {}),
                    }))}
                    onAskRabbiText={(q) => room.askRabbiText(q)}
                    onShareToRoomChat={(msg) => room.sendChat(msg)}
                  />
                ) : sideTab === 'participants' ? (
                  <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2">
                    <div
                      data-testid="chavruta-room-invite-card"
                      className="rounded-xl border border-[#C69E4B]/28 bg-[#0B0D12] p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#E4CFA3]">
                        <span className="inline-flex items-center gap-1.5">
                          <Link2 className="h-3.5 w-3.5 text-[#C69E4B]" aria-hidden="true" />
                          <span>{s.inviteCardTitle}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[#B7B0A1] tabular-nums">
                          {room.roomMeta.inviteCode}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#14171D] p-0.5 text-[10.5px]">
                        <button
                          type="button"
                          data-testid="chavruta-invite-mode-primary"
                          aria-pressed={inviteLinkMode === 'primary'}
                          onClick={() => setInviteLinkMode('primary')}
                          className={`min-h-[32px] rounded-md font-semibold transition-colors cursor-pointer ${
                            inviteLinkMode === 'primary'
                              ? 'bg-[#C69E4B]/25 text-[#FFF6DC]'
                              : 'text-[#B7B0A1] hover:text-[#E4CFA3]'
                          }`}
                        >
                          {s.primaryLink}
                        </button>
                        <button
                          type="button"
                          data-testid="chavruta-invite-mode-backup"
                          aria-pressed={inviteLinkMode === 'backup'}
                          onClick={() => setInviteLinkMode('backup')}
                          className={`min-h-[32px] rounded-md font-semibold transition-colors cursor-pointer ${
                            inviteLinkMode === 'backup'
                              ? 'bg-[#C69E4B]/25 text-[#FFF6DC]'
                              : 'text-[#B7B0A1] hover:text-[#E4CFA3]'
                          }`}
                        >
                          {s.backupLink}
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          readOnly
                          value={
                            inviteLinkMode === 'backup'
                              ? buildRoomBackupInviteUrl(room.roomMeta.inviteCode)
                              : buildRoomInviteUrl(room.roomMeta.inviteCode)
                          }
                          onFocus={(e) => e.currentTarget.select()}
                          aria-label={s.inviteCardTitle}
                          className="h-9 lg:h-6 min-w-0 flex-1 rounded-md border border-[#C69E4B]/20 bg-[#14171D] px-2 font-mono text-[11px] lg:text-[9.5px] text-[#F6EFE0] focus:border-[#C69E4B]/60 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopyInviteLink(inviteLinkMode)}
                          className="inline-flex h-9 lg:h-6 shrink-0 items-center gap-1 rounded-md border border-[#C69E4B]/45 bg-[#C69E4B]/22 px-2.5 text-[11px] lg:text-[9.5px] font-semibold text-[#F6EFE0] hover:bg-[#C69E4B]/35 cursor-pointer whitespace-nowrap"
                        >
                          {copiedInvite === (inviteLinkMode === 'backup' ? 'backup' : 'link') ? (
                            <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>
                            {copiedInvite === (inviteLinkMode === 'backup' ? 'backup' : 'link')
                              ? s.linkCopied
                              : s.inviteLink}
                          </span>
                        </button>
                      </div>
                      <p className="text-[10.5px] leading-snug text-[#B7B0A1]">
                        {s.backupLinkHint}
                      </p>
                    </div>

                    {raisedHands.length > 0 && (
                      <div className="space-y-1 border-b border-[#C69E4B]/18 pb-2">
                        <div className="px-1 text-[10px] font-semibold text-[#E4CFA3]">
                          {s.raisedHandsQueue} ({raisedHands.length})
                        </div>
                        {raisedHands.map((p) => (
                          <div
                            key={`hand-${p.id}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#C69E4B]/30 bg-[#C69E4B]/12 px-2 py-1 text-[10.5px]"
                          >
                            <span className="truncate font-medium text-[#F6EFE0]">{p.name}</span>
                            {room.isModerator && (
                              <button
                                type="button"
                                onClick={() => room.hostGrantFloor(p.id)}
                                className="shrink-0 rounded-md bg-[#C69E4B]/28 px-2 py-0.5 text-[9.5px] font-semibold text-[#FFF6DC] hover:bg-[#C69E4B]/42 cursor-pointer"
                              >
                                {s.grantFloor}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <ul className="space-y-0.5">
                      {room.participants.map((p) => {
                        const isSelf = p.id === room.selfId;
                        return (
                          <li
                            key={p.id}
                            className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-[#C69E4B]/10 text-[10.5px]"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {p.role === 'host' && (
                                <Crown
                                  className="h-3 w-3 shrink-0 text-[#DEC078]"
                                  aria-label={s.hostRole}
                                />
                              )}
                              {p.role === 'cohost' && (
                                <Shield
                                  className="h-3 w-3 shrink-0 text-[#E4CFA3]"
                                  aria-label={s.cohostRole}
                                />
                              )}
                              <span className="truncate text-[#F6EFE0]">
                                {p.name}
                                {isSelf ? ` (${s.you})` : ''}
                              </span>
                              {p.muted ? (
                                <MicOff
                                  className="h-2.5 w-2.5 shrink-0 text-rose-300/85"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Mic
                                  className="h-2.5 w-2.5 shrink-0 text-[#DEC078]"
                                  aria-hidden="true"
                                />
                              )}
                            </div>

                            {room.isModerator && !isSelf && p.role !== 'host' && (
                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => room.hostGrantFloor(p.hasRabbiFloor ? null : p.id)}
                                  title={p.hasRabbiFloor ? s.releaseFloor : s.grantFloor}
                                  aria-label={p.hasRabbiFloor ? s.releaseFloor : s.grantFloor}
                                  className={`flex h-6 w-6 items-center justify-center rounded-md cursor-pointer ${
                                    p.hasRabbiFloor
                                      ? 'bg-[#C69E4B]/30 text-[#FFF6DC]'
                                      : 'text-[#DFC27C] hover:bg-white/10'
                                  }`}
                                >
                                  <Sparkles className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => room.hostMuteParticipant(p.id)}
                                  title={s.muteParticipant}
                                  aria-label={s.muteParticipant}
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-[#DFC27C] hover:bg-white/10 cursor-pointer"
                                >
                                  <VolumeX className="h-3 w-3" />
                                </button>
                                {room.isModerator && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      room.hostSetRole(
                                        p.id,
                                        p.role === 'cohost' ? 'participant' : 'cohost'
                                      )
                                    }
                                    title={p.role === 'cohost' ? s.demoteCohost : s.promoteCohost}
                                    aria-label={
                                      p.role === 'cohost' ? s.demoteCohost : s.promoteCohost
                                    }
                                    className="flex h-6 w-6 items-center justify-center rounded-md text-[#E4CFA3] hover:bg-white/10 cursor-pointer"
                                  >
                                    <Shield className="h-3 w-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => room.hostRemoveParticipant(p.id)}
                                  title={s.removeParticipant}
                                  aria-label={s.removeParticipant}
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-rose-300/85 hover:bg-rose-500/20 cursor-pointer"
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
                    <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1.5 text-[11px]">
                      {room.chat.length === 0 ? (
                        <p className="py-6 text-center text-[10.5px] text-[#B7B0A1]/70">
                          {s.emptyChat}
                        </p>
                      ) : (
                        room.chat.map((msg) => {
                          if (msg.kind === 'system') {
                            return (
                              <div
                                key={msg.id}
                                className="text-center text-[9.5px] text-[#B7B0A1]/70"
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
                              className={`rounded-lg px-2 py-1.5 ${
                                isRabbiMsg
                                  ? 'bg-[#C69E4B]/14 border border-[#C69E4B]/35'
                                  : isRabbiQ
                                    ? 'bg-[#1D2028] border border-[#C69E4B]/25'
                                    : 'bg-[#161920] border border-white/[0.06]'
                              }`}
                            >
                              <div className="mb-0.5 text-[9.5px] font-semibold text-[#E4CFA3]">
                                {msg.senderName}
                                {isRabbiQ
                                  ? ` · ${s.rabbiQuestionBadge}`
                                  : isRabbiMsg
                                    ? ` · ${s.rabbiReplyBadge}`
                                    : ''}
                              </div>
                              <p dir="auto" className="whitespace-pre-wrap break-words text-[#F6EFE0]">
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
                      className="shrink-0 space-y-1 border-t border-[#C69E4B]/18 p-1.5"
                    >
                      <div className="flex items-center gap-1 text-[9.5px]">
                        <button
                          type="button"
                          onClick={() => setChatTarget('room')}
                          className={`rounded-full px-2 py-0.5 font-semibold cursor-pointer ${
                            chatTarget === 'room'
                              ? 'bg-[#C69E4B]/28 text-[#FFF6DC]'
                              : 'text-[#B7B0A1] hover:text-[#E4CFA3]'
                          }`}
                        >
                          {s.chatTargetRoom}
                        </button>
                        <button
                          type="button"
                          onClick={() => setChatTarget('rabbi')}
                          className={`rounded-full px-2 py-0.5 font-semibold cursor-pointer ${
                            chatTarget === 'rabbi'
                              ? 'bg-[#C69E4B]/28 text-[#FFF6DC]'
                              : 'text-[#B7B0A1] hover:text-[#E4CFA3]'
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
                          className="h-10 lg:h-8 min-w-0 flex-1 rounded-full border border-[#C69E4B]/25 bg-[#090B0E] px-3 text-[16px] lg:text-[11px] text-[#F6EFE0] placeholder:text-[#B7B0A1]/50 focus:border-[#C69E4B]/65 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!chatDraft.trim()}
                          aria-label={s.send}
                          className="flex h-10 w-10 lg:h-8 lg:w-8 shrink-0 items-center justify-center rounded-full border border-[#C69E4B]/45 bg-[#C69E4B]/22 text-[#E4CFA3] hover:bg-[#C69E4B]/38 disabled:opacity-40 cursor-pointer"
                        >
                          <Send className="h-4 w-4 lg:h-3 lg:w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </form>
                  </>
                ))}
            </aside>
          )}
        </div>

        {/* SCULPTED OBSIDIAN & GOLD BOTTOM DOCK (Exact match to Image 2!) */}
        <div className={isMobileCollapsed ? 'hidden lg:block shrink-0' : 'shrink-0'}>
        <ChavrutaRoomSculptedDock
          strings={s}
          railItems={railItems}
          handRaised={Boolean(room.selfParticipant?.handRaisedAt)}
          onToggleHand={room.toggleHandRaise}
          rabbiActive={isRabbiActive}
          rabbiSpeaking={room.isRabbiSpeaking}
          onClickRabbi={() => {
            if (room.isModerator) {
              if (isRabbiActive) {
                room.stopRabbi();
              } else {
                startRabbiWithBestKey();
              }
            } else {
              setSideTab('chat');
              setSideCollapsed(false);
              setChatTarget('rabbi');
            }
          }}
          onLeave={() => {
            setIsFullscreen(false);
            setMobilePanelMode('half');
            onFullWidthChange?.(false);
            void room.leaveRoom();
          }}
          quality={effectiveQuality}
          qualityLabel={qualityLabel}
          isSecureContext={isSecureContext}
          livekitState={livekitBadgeState}
          hostMenuSlot={hostMenuElement}
        />
        </div>

        {/* Audio / Video Device Settings Dialog */}
        {showDeviceSettings && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={s.deviceSettings}
            className="fixed inset-0 z-[460] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setShowDeviceSettings(false)}
          >
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#C69E4B]/45 bg-[#12151B] text-[#F6EFE0] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#C69E4B]/22 bg-[#181B22] px-4 py-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#E4CFA3]">
                  <Settings className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                  <span>{s.deviceSettings}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDeviceSettings(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-[#C69E4B]/25 text-[#DFC27C] hover:bg-white/10 cursor-pointer"
                  aria-label={s.close}
                >
                  <X className="h-4 w-4" />
                </button>
              </header>
              <div className="space-y-3.5 overflow-y-auto p-4 text-xs">
                <label className="block space-y-1">
                  <span className="font-medium text-[#E4CFA3]">{s.cameraDevice}</span>
                  <select
                    value={room.selectedVideoInputId}
                    onChange={(e) => void room.selectVideoDevice(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[#C69E4B]/30 bg-[#0A0C10] px-3 text-xs text-[#F6EFE0] focus:border-[#E4CFA3] focus:outline-none"
                  >
                    <option value="">{s.defaultDevice}</option>
                    {room.availableVideoInputs.map((dev, idx) => (
                      <option key={dev.deviceId || `cam-${idx}`} value={dev.deviceId}>
                        {dev.label || `${s.camera} ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-medium text-[#E4CFA3]">{s.micDevice}</span>
                  <select
                    value={room.selectedAudioInputId}
                    onChange={(e) => void room.selectAudioDevice(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[#C69E4B]/30 bg-[#0A0C10] px-3 text-xs text-[#F6EFE0] focus:border-[#E4CFA3] focus:outline-none"
                  >
                    <option value="">{s.defaultDevice}</option>
                    {room.availableAudioInputs.map((dev, idx) => (
                      <option key={dev.deviceId || `mic-${idx}`} value={dev.deviceId}>
                        {dev.label || `${s.mic} ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#C69E4B]/18">
                  <button
                    type="button"
                    onClick={() => void room.refreshMediaDevices()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#C69E4B]/30 bg-[#1B1E26] px-3 text-xs text-[#E4CFA3] hover:bg-[#242833] cursor-pointer"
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
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#C69E4B]/55 bg-[#C69E4B]/22 px-3 text-xs font-semibold text-[#FFF6DC] hover:bg-[#C69E4B]/35 cursor-pointer"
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
              className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#C69E4B]/45 bg-[#12151B] text-[#F6EFE0] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#C69E4B]/22 bg-[#181B22] px-4 py-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#E4CFA3]">
                  <KeyRound className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                  <span>{s.geminiApiKeySettings}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGeminiSettings(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-[#C69E4B]/25 text-[#DFC27C] hover:bg-white/10 cursor-pointer"
                  aria-label={s.close}
                >
                  <X className="h-4 w-4" />
                </button>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
                <GeminiSettingsSection isDark />
              </div>
              <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-[#C69E4B]/22 bg-[#181B22] px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setShowGeminiSettings(false)}
                  className="h-8 rounded-full border border-[#C69E4B]/30 px-4 text-xs text-[#DFC27C] hover:bg-white/10 cursor-pointer"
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
                    className="h-8 rounded-full border border-[#C69E4B]/55 bg-[#C69E4B]/25 px-4 text-xs font-semibold text-[#FFF6DC] hover:bg-[#C69E4B]/40 cursor-pointer"
                  >
                    {s.rabbiStart}
                  </button>
                )}
              </footer>
            </div>
          </div>
        )}

        {/* Mobile Actions Bottom Sheet (⋯) */}
        {mobileActionsOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={s.moreActions}
            data-testid="chavruta-mobile-actions-sheet"
            className="fixed inset-0 z-[455] flex lg:hidden items-end justify-center bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileActionsOpen(false)}
          >
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-t-3xl border-t border-[#C69E4B]/35 bg-[#12151C] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-[#F6EFE0] shadow-2xl space-y-2 max-h-[82dvh] overflow-y-auto overscroll-contain"
            >
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#C69E4B]/35" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2 border-b border-[#C69E4B]/18 pb-2">
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold text-[#F6EFE0]">
                    {room.roomMeta.title}
                  </div>
                  <div className="text-[12px] text-[#B7B0A1] tabular-nums">
                    {statusLabel} · {room.participants.length} {s.participantsTab} · {room.roomMeta.inviteCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileActionsOpen(false)}
                  aria-label={s.close}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#C69E4B]/25 text-[#E4CFA3] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {room.syncedDaf && (
                <div className="flex items-center justify-between gap-2 border-b border-[#C69E4B]/14 py-2 text-[13px]">
                  <span className="inline-flex min-w-0 items-center gap-2 text-[#E4CFA3]">
                    <BookOpen className="h-4 w-4 shrink-0 text-[#C69E4B]" aria-hidden="true" />
                    <span className="truncate">{room.syncedDaf.folioLabel}</span>
                  </span>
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
                        setMobileActionsOpen(false);
                      }}
                      className="min-h-[40px] shrink-0 rounded-lg border border-[#C69E4B]/45 bg-[#C69E4B]/20 px-3 text-[12px] font-semibold text-[#FFF6DC] cursor-pointer whitespace-nowrap"
                    >
                      {s.syncMyDaf}
                    </button>
                  ) : !room.followHost || !dafSyncedWithHost ? (
                    <button
                      type="button"
                      onClick={() => {
                        room.setFollowHost(true);
                        if (room.syncedDaf) onRequestDafJump?.(room.syncedDaf);
                        setMobileActionsOpen(false);
                      }}
                      className="min-h-[40px] shrink-0 rounded-lg border border-[#C69E4B]/50 bg-[#C69E4B]/25 px-3 text-[12px] font-semibold text-[#FFF6DC] cursor-pointer whitespace-nowrap"
                    >
                      {s.returnToHost}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        room.setFollowHost(false);
                        setMobileActionsOpen(false);
                      }}
                      className="min-h-[40px] shrink-0 px-2 text-[12px] text-[#B7B0A1] cursor-pointer whitespace-nowrap"
                    >
                      {s.followingHost}
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyInviteLink('primary');
                    setMobileActionsOpen(false);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-[13px] font-medium text-[#F6EFE0] hover:bg-white/5 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Link2 className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                    <span>{s.copyInviteLink} ({s.primaryLink})</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyInviteLink('backup');
                    setMobileActionsOpen(false);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-[13px] font-medium text-[#F6EFE0] hover:bg-white/5 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <ExternalLink className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                    <span>{s.copyInviteLink} ({s.backupLink})</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyInviteCode();
                    setMobileActionsOpen(false);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-[13px] font-medium text-[#F6EFE0] hover:bg-white/5 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Copy className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                    <span>{s.copyInviteCode} · {room.roomMeta.inviteCode}</span>
                  </span>
                </button>
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleShareInviteLink(inviteLinkMode);
                      setMobileActionsOpen(false);
                    }}
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-[13px] font-medium text-[#F6EFE0] hover:bg-white/5 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Share2 className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                      <span>{s.shareInvite}</span>
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setLayoutMode((m) => (m === 'spotlight' ? 'gallery' : 'spotlight'));
                    setMobileActionsOpen(false);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-[13px] font-medium text-[#F6EFE0] hover:bg-white/5 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <LayoutGrid className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                    <span>{layoutMode === 'spotlight' ? s.layoutGallery : s.layoutSpotlight}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleFullscreen();
                    setMobileActionsOpen(false);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-[13px] font-medium text-[#F6EFE0] hover:bg-white/5 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {isFullscreen ? (
                      <Minimize2 className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                    ) : (
                      <Maximize2 className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                    )}
                    <span>{isFullscreen ? s.exitFullscreen : s.enterFullscreen}</span>
                  </span>
                </button>
                {room.isModerator && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileActionsOpen(false);
                      setShowGeminiSettings(true);
                    }}
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-[13px] font-medium text-[#F6EFE0] hover:bg-white/5 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <KeyRound className="h-4 w-4 text-[#C69E4B]" aria-hidden="true" />
                      <span>{s.geminiApiKeySettings}</span>
                    </span>
                    <span className="text-[11px] text-[#B7B0A1] truncate max-w-[120px]">
                      {rabbiSubtitle}
                    </span>
                  </button>
                )}
              </div>

              {!isOnBackupOrigin && (
                <a
                  href={buildRoomBackupInviteUrl(room.roomMeta.inviteCode)}
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#C69E4B]/35 bg-[#C69E4B]/12 px-3 text-[12.5px] font-semibold text-[#E4CFA3]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>{s.openBackupUrl}</span>
                </a>
              )}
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
          onOpenGeminiSettings={() => {
            setShowContextDrawer(false);
            setShowGeminiSettings(true);
          }}
        />

        <ChavrutaResearchBoardDrawer
          open={showResearchBoard}
          onClose={() => setShowResearchBoard(false)}
          lang={normalizeTorahAiLang(activeLang)}
          session={room.researchSession}
          status={room.researchStatus}
          isModerator={room.isModerator}
          canAskRabbi={room.isModerator || Boolean(room.settings?.allowParticipantAskRabbi)}
          onSetRole={(role) => {
            room.setResearchRole(role);
          }}
          onSubmitQuestion={(text) => {
            const userKey = loadGeminiSettings()?.apiKey?.trim() || undefined;
            room.submitResearchQuestion(text, userKey);
          }}
          onAddArgument={(text, citedRefs) => {
            room.addResearchArgument(text, citedRefs);
          }}
          onEvaluateArgument={(argumentId) => {
            room.evaluateResearchArgument(argumentId);
          }}
          onGenerateReport={() => {
            room.generateResearchReport();
          }}
          onReset={() => {
            room.resetResearchSession();
          }}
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
  // VIEW 2: LOBBY / CREATE / PRE-JOIN (Obsidian & Gold Theme)
  // =========================================================================
  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="chavruta-group-room-lobby"
      aria-label={s.studyRoomTitle}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-[#C69E4B]/40 bg-[radial-gradient(125%_110%_at_50%_0%,#23262E_0%,#14171D_48%,#090B0E_100%)] text-[#F6EFE0] shadow-[0_20px_54px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(228,207,163,0.22)]"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#C69E4B]/22 bg-[#12141A]/95 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {subMode !== 'browse' && (
            <button
              type="button"
              onClick={() => {
                setLobbyError(null);
                setPendingTargetCode(null);
                setSubMode('browse');
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#C69E4B]/30 bg-[#181B22] text-[#E4CFA3] hover:bg-white/10 cursor-pointer"
              aria-label={s.back}
            >
              <ArrowLeft className={`h-3.5 w-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-[#E4CFA3]">
              {subMode === 'create'
                ? s.createRoom
                : subMode === 'prejoin'
                  ? s.joinRoom
                  : s.studyRoomTitle}
            </h2>
            <p className="truncate text-[10.5px] text-[#B7B0A1]">{s.studyRoomsSubtitle}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {subMode === 'browse' && (
            <button
              type="button"
              data-testid="chavruta-admin-toggle"
              onClick={() => {
                if (showAdminPanel) {
                  closeAdminPanel();
                } else {
                  setShowAdminPanel(true);
                  setAdminNotice(null);
                  setAdminConfirmStep(false);
                }
              }}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border cursor-pointer ${
                showAdminPanel
                  ? 'border-[#E4CFA3]/70 bg-[#C69E4B]/25 text-[#FFF6DC]'
                  : 'border-[#C69E4B]/25 bg-[#181B22] text-[#B7B0A1] hover:text-[#DFC27C] hover:bg-white/10'
              }`}
              title={s.adminTools}
              aria-label={s.adminTools}
            >
              <Shield className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              closeAdminPanel();
              stopPrejoinPreview();
              onClose();
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#C69E4B]/30 bg-[#181B22] text-[#DFC27C] hover:bg-white/10 cursor-pointer"
            aria-label={s.close}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {!roomWsSupported && (
          <div
            role="status"
            data-testid="chavruta-room-ws-warning"
            className="rounded-xl border border-[#C69E4B]/40 bg-[#1E1A11] px-3 py-2 text-xs text-[#E4CFA3]"
          >
            {s.wsNotConfiguredWarning}
          </div>
        )}
        {lobbyError && (
          <div
            role="alert"
            data-testid="chavruta-lobby-error"
            data-error-reason={lobbyErrorReason ?? undefined}
            className="flex items-start justify-between gap-3 rounded-xl border border-rose-400/40 bg-rose-950/50 px-3 py-2.5 text-xs text-rose-100"
          >
            <span className="min-w-0 flex-1 break-words leading-relaxed">{lobbyError}</span>
            <button
              type="button"
              data-testid="chavruta-lobby-retry-btn"
              onClick={() => void fetchPublicRooms()}
              disabled={loadingRooms}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-300/40 bg-rose-900/50 px-2.5 py-1 text-[11px] font-medium text-rose-50 transition hover:bg-rose-800/60 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3 w-3 ${loadingRooms ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{s.retryLoadRooms}</span>
            </button>
          </div>
        )}

        {showAdminPanel && subMode === 'browse' && (
          <div
            data-testid="chavruta-admin-panel"
            className="rounded-xl border border-[#C69E4B]/35 bg-[#12141A] p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E4CFA3]">
                <Shield className="h-3.5 w-3.5 text-[#C69E4B]" />
                <span>{s.adminTools}</span>
              </div>
              <button
                type="button"
                onClick={closeAdminPanel}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-[#181B22] text-[#B7B0A1] hover:text-white cursor-pointer"
                aria-label={s.close}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
            <label className="block space-y-1 text-[11px]">
              <span className="text-[#B7B0A1]">{s.adminKeyLabel}</span>
              <input
                type="password"
                autoComplete="off"
                data-testid="chavruta-admin-key-input"
                value={adminKeyInput}
                onChange={(e) => {
                  setAdminKeyInput(e.target.value);
                  setAdminConfirmStep(false);
                }}
                placeholder={s.adminKeyPlaceholder}
                className="h-8 w-full rounded-lg border border-[#C69E4B]/28 bg-[#090B0E] px-2.5 text-xs text-[#F6EFE0] focus:border-[#C69E4B]/70 focus:outline-none"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="chavruta-admin-summary-btn"
                disabled={adminBusy || !adminKeyInput.trim()}
                onClick={() => void handleAdminAction('summary')}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#C69E4B]/35 bg-[#181B22] px-3 text-[11px] font-medium text-[#E4CFA3] hover:bg-[#222630] disabled:opacity-45 cursor-pointer"
              >
                {adminBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                <span>{s.adminCheckRooms}</span>
              </button>
              <button
                type="button"
                data-testid="chavruta-admin-delete-all-btn"
                disabled={adminBusy || !adminKeyInput.trim()}
                onClick={() => void handleAdminAction('delete_all')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold disabled:opacity-45 cursor-pointer ${
                  adminConfirmStep
                    ? 'border-rose-400/80 bg-rose-600/40 text-rose-50'
                    : 'border-rose-400/35 bg-rose-950/40 text-rose-200 hover:bg-rose-500/25'
                }`}
              >
                {adminBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                <span>{adminConfirmStep ? s.adminDeleteAllConfirm : s.adminDeleteAll}</span>
              </button>
            </div>
            {adminSummary && (
              <p
                data-testid="chavruta-admin-summary"
                className="font-mono text-[11px] text-[#E4CFA3]/90 tabular-nums"
              >
                {s.adminSummaryText(
                  adminSummary.total,
                  adminSummary.publicCount,
                  adminSummary.privateCount,
                  adminSummary.expiredCount
                )}
              </p>
            )}
            {adminNotice && (
              <p
                role={adminNotice.kind === 'error' ? 'alert' : 'status'}
                className={`text-[11px] ${
                  adminNotice.kind === 'error' ? 'text-rose-200' : 'text-emerald-300'
                }`}
              >
                {adminNotice.text}
              </p>
            )}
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
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E4CFA3]/75 bg-[linear-gradient(180deg,#D4B46A_0%,#9E7524_100%)] px-4 text-xs font-semibold text-[#0B0C0F] shadow-[0_0_16px_rgba(198,158,75,0.32)] hover:brightness-110 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{s.createNewRoom}</span>
              </button>
              <button
                type="button"
                onClick={() => void fetchPublicRooms()}
                disabled={loadingRooms}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#C69E4B]/30 bg-[#181B22] px-3.5 text-xs font-medium text-[#E4CFA3] hover:bg-[#222630] whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                <span>{s.refresh}</span>
              </button>
            </div>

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
              className="flex flex-col sm:flex-row gap-2 border-y border-[#C69E4B]/18 py-2.5"
            >
              <input
                type="text"
                data-testid="chavruta-room-invite-input"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder={s.inviteInputPlaceholder}
                className="h-9 min-w-0 flex-1 rounded-full border border-[#C69E4B]/28 bg-[#090B0E] px-3.5 font-mono text-xs tracking-wide text-[#F6EFE0] placeholder:font-sans placeholder:normal-case placeholder:text-[#B7B0A1]/50 focus:border-[#C69E4B]/70 focus:outline-none"
              />
              <button
                type="submit"
                className="h-9 shrink-0 rounded-full border border-[#C69E4B]/50 bg-[#C69E4B]/20 px-4 text-xs font-semibold text-[#E4CFA3] hover:bg-[#C69E4B]/32 whitespace-nowrap cursor-pointer"
              >
                {s.joinByCode}
              </button>
            </form>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[#E4CFA3]">
                <span>{s.publicRooms}</span>
                <span className="font-mono text-[11px] font-normal text-[#B7B0A1] tabular-nums">
                  {publicRooms.length}
                </span>
              </div>

              {loadingRooms && publicRooms.length === 0 ? (
                <div className="flex items-center justify-center py-6 text-xs text-[#B7B0A1] gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-[#C69E4B]" />
                  <span>{s.loading}</span>
                </div>
              ) : publicRooms.length === 0 ? (
                <div className="rounded-xl border border-[#C69E4B]/20 bg-[#14171D]/80 p-5 text-center space-y-1.5">
                  <p className="text-xs text-[#E4CFA3]">{s.noPublicRooms}</p>
                  <p className="text-[11px] text-[#B7B0A1]">{s.noPublicRoomsHint}</p>
                </div>
              ) : (
                <div className="divide-y divide-[#C69E4B]/14 rounded-xl border border-[#C69E4B]/22 bg-[#14171D]/85">
                  {publicRooms.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-[#F6EFE0]">
                          <span className="truncate">{item.title}</span>
                          {item.isLocked && (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-[#DEC078]" aria-label={s.locked} />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#B7B0A1]">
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
                      <div className="flex shrink-0 items-center gap-1.5">
                        {Boolean(
                          ownedRooms[item.id] &&
                            (Boolean(ownedRooms[item.id]?.creatorToken) ||
                              ownedRooms[item.id]?.isCreator !== false)
                        ) && (
                          <button
                            type="button"
                            data-testid={`chavruta-lobby-delete-room-${item.id}`}
                            disabled={deletingRoomId === item.id}
                            onClick={() => {
                              if (confirmDeleteRoomId !== item.id) {
                                setConfirmDeleteRoomId(item.id);
                                return;
                              }
                              void handleDeleteRoom(item.id, ownedRooms[item.id], false);
                            }}
                            title={
                              confirmDeleteRoomId === item.id
                                ? s.deleteRoomConfirm
                                : s.deleteRoom
                            }
                            aria-label={
                              confirmDeleteRoomId === item.id
                                ? s.deleteRoomConfirm
                                : s.deleteRoom
                            }
                            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                              confirmDeleteRoomId === item.id
                                ? 'border-rose-400/70 bg-rose-600/35 text-rose-100'
                                : 'border-rose-400/30 bg-rose-950/35 text-rose-300 hover:bg-rose-500/20'
                            }`}
                          >
                            {deletingRoomId === item.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                            {confirmDeleteRoomId === item.id && (
                              <span>{s.deleteRoomConfirm}</span>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={item.isLocked || item.participantCount >= item.maxParticipants}
                          onClick={() => {
                            setPendingTargetCode(item.id);
                            setLobbyError(null);
                            setSubMode('prejoin');
                          }}
                          className="h-8 shrink-0 rounded-full border border-[#C69E4B]/50 bg-[#C69E4B]/22 px-4 text-xs font-semibold text-[#FFF6DC] hover:bg-[#C69E4B]/36 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          {s.join}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!livekitServerReady && (
                <p className="text-[10.5px] text-[#B7B0A1] leading-relaxed">{s.livekitSetupHint}</p>
              )}
            </div>
          </>
        )}

        {subMode === 'create' && (
          <form onSubmit={(e) => void handleCreateRoom(e)} className="space-y-3">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#E4CFA3]">{s.yourName}</span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={s.namePlaceholder}
                className="h-9 w-full rounded-xl border border-[#C69E4B]/28 bg-[#090B0E] px-3 text-sm text-[#F6EFE0] focus:border-[#C69E4B]/70 focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#E4CFA3]">{s.roomTitleLabel}</span>
              <input
                type="text"
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                placeholder={s.roomTitlePlaceholder(passageContext.folioLabel)}
                className="h-9 w-full rounded-xl border border-[#C69E4B]/28 bg-[#090B0E] px-3 text-sm text-[#F6EFE0] focus:border-[#C69E4B]/70 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1 text-xs">
                <span className="font-medium text-[#E4CFA3]">{s.visibility}</span>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#090B0E] p-1 border border-[#C69E4B]/22">
                  <button
                    type="button"
                    onClick={() => setVisibility('public')}
                    className={`h-7 rounded-lg text-xs font-medium cursor-pointer ${
                      visibility === 'public'
                        ? 'bg-[#C69E4B]/28 text-[#FFF6DC]'
                        : 'text-[#B7B0A1] hover:text-[#E4CFA3]'
                    }`}
                  >
                    {s.visibilityPublic}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('private')}
                    className={`h-7 rounded-lg text-xs font-medium cursor-pointer ${
                      visibility === 'private'
                        ? 'bg-[#C69E4B]/28 text-[#FFF6DC]'
                        : 'text-[#B7B0A1] hover:text-[#E4CFA3]'
                    }`}
                  >
                    {s.visibilityPrivate}
                  </button>
                </div>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[#E4CFA3]">{s.studyLevel}</span>
                <select
                  value={studyLevel}
                  onChange={(e) => setStudyLevel(e.target.value as ChavrutaStudyLevel)}
                  className="h-9 w-full rounded-xl border border-[#C69E4B]/28 bg-[#090B0E] px-3 text-xs text-[#F6EFE0] focus:border-[#C69E4B]/70 focus:outline-none"
                >
                  {CHAVRUTA_STUDY_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {getChavrutaStudyLevelMeta(lvl, activeLang).label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1.5 border-t border-[#C69E4B]/18 pt-2.5 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>{s.createAllowSelfUnmute}</span>
                <input
                  type="checkbox"
                  checked={allowSelfUnmute}
                  onChange={(e) => setAllowSelfUnmute(e.target.checked)}
                  className="h-4 w-4 accent-[#C69E4B]"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>{s.createAllowAskRabbi}</span>
                <input
                  type="checkbox"
                  checked={allowAskRabbi}
                  onChange={(e) => setAllowAskRabbi(e.target.checked)}
                  className="h-4 w-4 accent-[#C69E4B]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={busySubmit}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[#E4CFA3]/75 bg-[linear-gradient(180deg,#D4B46A_0%,#9E7524_100%)] px-5 text-xs font-semibold text-[#0B0C0F] shadow-[0_0_16px_rgba(198,158,75,0.32)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {busySubmit && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{s.createAndEnter}</span>
            </button>
          </form>
        )}

        {subMode === 'prejoin' && (
          <form onSubmit={(e) => void handleEnterByCode(e)} className="space-y-3.5">
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#C69E4B]/30 bg-[#0A0C10]">
              {prejoinCamOn && prejoinStream ? (
                <video
                  ref={prejoinVideoRef}
                  muted
                  playsInline
                  autoPlay
                  className="h-full w-full object-cover -scale-x-100"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-[#B7B0A1]">
                  <VideoOff className="h-7 w-7 opacity-65 text-[#C69E4B]" />
                  <span>{s.cameraOffLabel}</span>
                </div>
              )}
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPrejoinMicOn((v) => !v)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border cursor-pointer ${
                    prejoinMicOn
                      ? 'border-[#E4CFA3] bg-[#C69E4B]/35 text-[#FFF6DC] shadow-[0_0_14px_rgba(198,158,75,0.45)]'
                      : 'border-white/20 bg-black/70 text-rose-300'
                  }`}
                  aria-label={prejoinMicOn ? s.micOn : s.micOff}
                >
                  {prejoinMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPrejoinCamOn((v) => !v)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border cursor-pointer ${
                    prejoinCamOn
                      ? 'border-[#E4CFA3] bg-[#C69E4B]/35 text-[#FFF6DC] shadow-[0_0_14px_rgba(198,158,75,0.45)]'
                      : 'border-white/20 bg-black/70 text-rose-300'
                  }`}
                  aria-label={prejoinCamOn ? s.cameraOn : s.cameraOff}
                >
                  {prejoinCamOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#E4CFA3]">{s.yourName}</span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={s.namePlaceholder}
                className="h-9 w-full rounded-xl border border-[#C69E4B]/28 bg-[#090B0E] px-3 text-sm text-[#F6EFE0] focus:border-[#C69E4B]/70 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={busySubmit}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[#E4CFA3]/75 bg-[linear-gradient(180deg,#D4B46A_0%,#9E7524_100%)] px-5 text-sm font-semibold text-[#0B0C0F] shadow-[0_0_16px_rgba(198,158,75,0.32)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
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
