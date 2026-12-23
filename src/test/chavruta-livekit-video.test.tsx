import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { afterEach } from 'vitest';
import { RoomVideoTile } from '../features/chavruta/RoomVideoTile';
import {
  classifyLiveKitConnectError,
  classifyMediaError,
  formatRoomDuration,
  getRoomStrings,
  isRtlLang,
} from '../features/chavruta/chavrutaRoomI18n';
import type { RoomParticipant } from '../features/chavruta/roomTypes';
import {
  ChavrutaGroupRoomWorkspace,
  type ChavrutaRoomHookReturn,
} from '../features/chavruta/ChavrutaGroupRoomModal';
import type { ChavrutaPassageContext } from '../features/chavruta/chavrutaTypes';

afterEach(() => {
  cleanup();
});

function makeParticipant(overrides: Partial<RoomParticipant> = {}): RoomParticipant {
  return {
    id: 'p-guest',
    name: 'Moshe',
    role: 'participant',
    muted: false,
    videoOn: false,
    screenSharing: false,
    handRaisedAt: null,
    hasRabbiFloor: false,
    isSpotlight: false,
    joinedAt: Date.now(),
    ...overrides,
  };
}

describe('RoomVideoTile LiveKit attachment', () => {
  it('calls livekitTrack.attach(video) on mount and detach(video) on unmount', () => {
    const attach = vi.fn((el: HTMLMediaElement) => el);
    const detach = vi.fn();
    const fakeTrack = { attach, detach, sid: 'TR_video_1' };

    const { container, unmount } = render(
      <RoomVideoTile
        participant={makeParticipant({ videoOn: false })}
        isSelf={false}
        isActiveSpeaker={false}
        livekitTrack={fakeTrack}
        lang="en"
      />
    );

    const videoEl = container.querySelector('video');
    expect(videoEl).not.toBeNull();
    expect(videoEl?.muted).toBe(true);
    expect(videoEl?.playsInline).toBe(true);
    expect(videoEl?.autoplay).toBe(true);
    expect(attach).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledWith(videoEl);

    unmount();
    expect(detach).toHaveBeenCalledTimes(1);
    expect(detach).toHaveBeenCalledWith(videoEl);
  });

  it('shows avatar underlay until decoded frame arrives and enforces inline muted attributes', () => {
    const attach = vi.fn((el: HTMLMediaElement) => el);
    const detach = vi.fn();
    const fakeTrack = { attach, detach, sid: 'TR_video_2' };

    const { container, queryByTestId } = render(
      <RoomVideoTile
        participant={makeParticipant({ id: 'p-remote', videoOn: true })}
        isSelf={false}
        isActiveSpeaker={false}
        livekitTrack={fakeTrack}
        lang="ka"
      />
    );

    const videoEl = container.querySelector('video')!;
    expect(videoEl).not.toBeNull();
    expect(videoEl.muted).toBe(true);
    expect(videoEl.defaultMuted).toBe(true);
    expect(videoEl.getAttribute('playsinline')).toBe('');
    expect(videoEl.getAttribute('webkit-playsinline')).toBe('');
    expect(queryByTestId('room-avatar-p-remote')).not.toBeNull();
    expect(videoEl.className).toContain('opacity-0');

    Object.defineProperty(videoEl, 'videoWidth', { configurable: true, value: 640 });
    Object.defineProperty(videoEl, 'videoHeight', { configurable: true, value: 360 });
    fireEvent.loadedData(videoEl);

    expect(queryByTestId('room-avatar-p-remote')).toBeNull();
    expect(videoEl.className).toContain('opacity-100');
  });

  it('retries play() on trackVersion bump (unmute) and shows tap-to-play on NotAllowedError', async () => {
    const attach = vi.fn((el: HTMLMediaElement) => el);
    const detach = vi.fn();
    const fakeTrack = { attach, detach, sid: 'TR_video_3' };

    const originalPlay = HTMLMediaElement.prototype.play;
    let shouldReject = true;
    const playSpy = vi.fn(function (this: HTMLMediaElement) {
      if (shouldReject) {
        return Promise.reject(Object.assign(new Error('Autoplay blocked'), { name: 'NotAllowedError' }));
      }
      return Promise.resolve();
    });
    HTMLMediaElement.prototype.play = playSpy;

    try {
      const { rerender, findByTestId, queryByTestId } = render(
        <RoomVideoTile
          participant={makeParticipant({ id: 'p-retry', videoOn: true })}
          isSelf={false}
          isActiveSpeaker={false}
          livekitTrack={fakeTrack}
          trackVersion={1}
          lang="en"
        />
      );

      const retryBtn = await findByTestId('room-tile-play-retry-p-retry');
      expect(retryBtn).toBeTruthy();
      expect(playSpy).toHaveBeenCalledTimes(1);

      // Simulate TrackUnmuted incrementing trackVersion while autoplay is now allowed
      shouldReject = false;
      rerender(
        <RoomVideoTile
          participant={makeParticipant({ id: 'p-retry', videoOn: true })}
          isSelf={false}
          isActiveSpeaker={false}
          livekitTrack={fakeTrack}
          trackVersion={2}
          lang="en"
        />
      );

      await waitFor(() => {
        expect(playSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
        expect(queryByTestId('room-tile-play-retry-p-retry')).toBeNull();
      });
    } finally {
      HTMLMediaElement.prototype.play = originalPlay;
    }
  });

  it('localizes hand & you badges across Georgian, English, and Hebrew', () => {
    const p = makeParticipant({ handRaisedAt: Date.now() });

    const ka = render(
      <RoomVideoTile participant={p} isSelf isActiveSpeaker={false} lang="ka" />
    );
    expect(ka.container.textContent).toContain('ხელი');
    expect(ka.container.textContent).toContain('თქვენ');
    ka.unmount();

    const en = render(
      <RoomVideoTile participant={p} isSelf isActiveSpeaker={false} lang="en" />
    );
    expect(en.container.textContent).toContain('Hand');
    expect(en.container.textContent).toContain('You');
    en.unmount();

    const he = render(
      <RoomVideoTile participant={p} isSelf isActiveSpeaker={false} lang="he" />
    );
    expect(he.container.textContent).toContain('יד');
    expect(he.container.textContent).toContain('אתם');
    he.unmount();
  });
});

describe('chavrutaRoomI18n helpers', () => {
  it('detects RTL only for Hebrew', () => {
    expect(isRtlLang('he')).toBe(true);
    expect(isRtlLang('ka')).toBe(false);
    expect(isRtlLang('en')).toBe(false);
    expect(isRtlLang('ru')).toBe(false);
  });

  it('formats elapsed durations cleanly', () => {
    expect(formatRoomDuration(0)).toBe('00:00');
    expect(formatRoomDuration(65)).toBe('01:05');
    expect(formatRoomDuration(3661)).toBe('1:01:01');
  });

  it('classifies camera/mic errors accurately in ka/en/he', () => {
    const notAllowed = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    const notFound = Object.assign(new Error('Requested device not found'), { name: 'NotFoundError' });
    const busy = Object.assign(new Error('Could not start video source'), { name: 'NotReadableError' });
    const noPub = new Error('insufficient permissions: canPublish is false');

    expect(classifyMediaError(notAllowed, 'camera', 'en')).toContain('permission denied');
    expect(classifyMediaError(notAllowed, 'camera', 'ka')).toContain('ნებართვა');
    expect(classifyMediaError(notAllowed, 'camera', 'he')).toContain('הרשאת');

    expect(classifyMediaError(notFound, 'camera', 'en')).toContain('No camera found');
    expect(classifyMediaError(busy, 'microphone', 'en')).toContain('already in use');
    expect(classifyMediaError(noPub, 'camera', 'ka')).toContain('შეზღუდულია');
  });

  it('redacts tokens in LiveKit connect error messages', () => {
    const msg = classifyLiveKitConnectError(
      new Error('ws failed Bearer secretJWT token=abc123'),
      'en'
    );
    expect(msg).not.toContain('secretJWT');
    expect(msg).not.toContain('abc123');
    expect(msg).toContain('[redacted]');
  });

  it('returns populated strings for all supported languages', () => {
    for (const lang of ['ka', 'en', 'he', 'ru', 'fr', 'es', 'de']) {
      const s = getRoomStrings(lang);
      expect(s.camera.length).toBeGreaterThan(0);
      expect(s.mic.length).toBeGreaterThan(0);
      expect(s.leave.length).toBeGreaterThan(0);
      expect(s.collapse.length).toBeGreaterThan(0);
      expect(s.expand.length).toBeGreaterThan(0);
      expect(s.videoSection.length).toBeGreaterThan(0);
      expect(s.livekitConnected).toBe('LiveKit');
    }
  });
});

describe('ChavrutaGroupRoomWorkspace Glassmorphism & RTL', () => {
  function makeMockRoom(): ChavrutaRoomHookReturn {
    const self = makeParticipant({ id: 'host-1', name: 'David', role: 'host' });
    const guest = makeParticipant({ id: 'guest-2', name: 'Avi', role: 'participant' });
    return {
      inRoom: true,
      connectionStatus: 'connected',
      errorMessage: null,
      mediaNotice: null,
      clearMediaNotice: vi.fn(),
      roomMeta: {
        id: 'room-1',
        title: 'Berakhot 2a',
        visibility: 'public',
        inviteCode: 'TEST-1234',
        maxParticipants: 20,
        lang: 'he',
        studyLevel: 'intermediate',
        hostId: 'host-1',
        livekitConfigured: true,
        createdAt: Date.now(),
      },
      settings: {
        allowSelfUnmute: true,
        allowParticipantAskRabbi: true,
        allowParticipantScreenShare: true,
        isLocked: false,
      },
      syncedDaf: {
        tractateId: 'berakhot',
        dafId: '2a',
        folioLabel: 'Berakhot 2a',
        updatedByName: 'David',
        updatedAt: Date.now(),
      },
      participants: [self, guest],
      chat: [],
      rabbi: {
        status: 'disconnected',
        expression: 'listening',
        errorMessage: null,
        errorCode: null,
        floorParticipantId: null,
        floorParticipantName: null,
        syncedRefLabel: null,
      },
      selfId: 'host-1',
      selfParticipant: self,
      isHost: true,
      isModerator: true,
      canShareScreen: true,
      activeScreenSharer: null,
      followHost: true,
      setFollowHost: vi.fn(),
      isMicOn: true,
      isCameraOn: false,
      isScreenSharing: false,
      screenShareMode: 'none',
      localScreenStream: null,
      remoteScreenShares: new Map(),
      remoteLiveKitScreenTracks: new Map(),
      isSpeakingToRabbi: false,
      isRabbiSpeaking: false,
      activeSpeakerIds: new Set(),
      livekitConnected: true,
      livekitConnecting: false,
      livekitQuality: 'good',
      roomConnectedAt: Date.now() - 125000,
      localVideoStream: null,
      localLiveKitVideoTrack: null,
      remoteVideoTracks: new Map(),
      remoteLiveKitVideoTracks: new Map(),
      availableAudioInputs: [],
      availableVideoInputs: [],
      selectedAudioInputId: '',
      selectedVideoInputId: '',
      refreshMediaDevices: vi.fn(),
      selectAudioDevice: vi.fn(),
      selectVideoDevice: vi.fn(),
      subscribeRabbiAudioLevel: vi.fn(() => () => undefined),
      subscribeRabbiBargeIn: vi.fn(() => () => undefined),
      enterRoom: vi.fn(),
      leaveRoom: vi.fn(),
      retryConnection: vi.fn(),
      sendChat: vi.fn(() => true),
      askRabbiText: vi.fn(() => true),
      toggleHandRaise: vi.fn(),
      toggleMic: vi.fn(),
      toggleCamera: vi.fn(),
      toggleScreenShare: vi.fn(),
      stopScreenShare: vi.fn(),
      toggleSpeakToRabbi: vi.fn(),
      claimRabbiFloor: vi.fn(),
      releaseRabbiFloor: vi.fn(),
      startRabbi: vi.fn(),
      stopRabbi: vi.fn(),
      interruptRabbi: vi.fn(),
      sendRabbiSnapshot: vi.fn(),
      syncDafToRoom: vi.fn(),
      hostGrantFloor: vi.fn(),
      hostMuteParticipant: vi.fn(),
      hostMuteAll: vi.fn(),
      hostUpdateSettings: vi.fn(),
      hostSetSpotlight: vi.fn(),
      hostSetRole: vi.fn(),
      hostRemoveParticipant: vi.fn(),
      attachedContexts: [],
      attachContext: vi.fn(),
      toggleContext: vi.fn(),
      removeContext: vi.fn(),
      visualHistory: [],
      activeVisual: null,
      visualOpen: false,
      visualLoading: false,
      visualError: null,
      visualOffer: null,
      openVisualStudio: vi.fn(),
      closeVisualStudio: vi.fn(),
      generateVisual: vi.fn(),
      acceptVisualOffer: vi.fn(),
      dismissVisualOffer: vi.fn(),
      selectVisualArtifact: vi.fn(),
    } as unknown as ChavrutaRoomHookReturn;
  }

  it('renders RTL Hebrew active room with all required controls and LiveKit badge', () => {
    const { getByTestId, container } = render(
      <ChavrutaGroupRoomWorkspace
        open
        onClose={vi.fn()}
        room={makeMockRoom()}
        passageContext={{
          tractateId: 'berakhot',
          tractateNameHe: 'ברכות',
          dafId: '2a',
          folioLabel: 'Berakhot 2a',
          gemaraTextHe: '',
          rashiTextHe: '',
          tosafotTextHe: '',
          marginalia: [],
        } as unknown as ChavrutaPassageContext}
        getPdfCanvas={() => null}
        uiLang="he"
      />
    );

    const root = getByTestId('chavruta-group-room-active');
    expect(root.getAttribute('dir')).toBe('rtl');
    const sculptedDock = getByTestId('chavruta-sculpted-dock');
    expect(sculptedDock.getAttribute('dir')).toBe('ltr');
    expect(getByTestId('chavruta-room-hand-btn')).toBeTruthy();
    expect(getByTestId('chavruta-room-center-rabbi-btn')).toBeTruthy();
    expect(getByTestId('chavruta-room-screen-share-btn')).toBeTruthy();
    expect(getByTestId('chavruta-room-context-btn')).toBeTruthy();
    expect(getByTestId('chavruta-room-visual-btn')).toBeTruthy();
    expect(getByTestId('chavruta-room-daf-sync-toggle')).toBeTruthy();
    expect(getByTestId('chavruta-host-menu-btn')).toBeTruthy();
    const railButtons = Array.from(
      sculptedDock.querySelectorAll('div.overflow-x-auto button')
    );
    expect(railButtons[2]?.getAttribute('data-testid')).toBe('chavruta-host-menu-btn');
    fireEvent.click(getByTestId('chavruta-host-menu-btn'));
    expect(getByTestId('chavruta-host-delete-room-btn')).toBeTruthy();
    expect(getByTestId('chavruta-room-settings-btn')).toBeTruthy();
    expect(getByTestId('chavruta-room-leave-btn')).toBeTruthy();
    const grooveContainer = sculptedDock.querySelector('div.z-20.flex.items-center') as HTMLElement | null;
    expect(grooveContainer).toBeTruthy();
    const grooveTop = parseFloat(grooveContainer?.style.top || '0');
    expect(grooveTop).toBeGreaterThanOrEqual(28);
    expect(grooveTop).toBeLessThanOrEqual(42);
    expect(parseFloat(grooveContainer?.style.height || '0')).toBeGreaterThanOrEqual(32);
    expect(getByTestId('chavruta-room-livekit-badge').textContent).toContain('LiveKit');
    expect(container.textContent).toContain('מצלמה');
    expect(container.textContent).toContain('מיקרופון');
    expect(container.textContent).toContain('עזיבה');
  });

  it('toggles collapsible details strip, video section, and side drawer', () => {
    const { getByTestId, queryByTestId } = render(
      <ChavrutaGroupRoomWorkspace
        open
        onClose={vi.fn()}
        room={makeMockRoom()}
        passageContext={{
          tractateId: 'berakhot',
          tractateNameHe: 'ברכות',
          dafId: '2a',
          folioLabel: 'Berakhot 2a',
          gemaraTextHe: '',
          rashiTextHe: '',
          tosafotTextHe: '',
          marginalia: [],
        } as unknown as ChavrutaPassageContext}
        getPdfCanvas={() => null}
        uiLang="ka"
      />
    );

    // Details strip starts expanded and can collapse/re-expand
    expect(getByTestId('chavruta-top-details-strip')).toBeTruthy();
    fireEvent.click(getByTestId('chavruta-toggle-details-strip'));
    expect(queryByTestId('chavruta-top-details-strip')).toBeNull();
    fireEvent.click(getByTestId('chavruta-toggle-details-strip'));
    expect(getByTestId('chavruta-top-details-strip')).toBeTruthy();

    // Video section toggles aria-expanded cleanly
    const videoToggle = getByTestId('chavruta-video-section-toggle');
    expect(videoToggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(videoToggle);
    expect(videoToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(videoToggle);
    expect(videoToggle.getAttribute('aria-expanded')).toBe('true');

    // Side drawer toggles aria-expanded cleanly
    const sideToggle = getByTestId('chavruta-side-section-toggle');
    expect(sideToggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(sideToggle);
    expect(sideToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(sideToggle);
    expect(sideToggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('renders LTR Georgian active room with Georgian labels', () => {
    const { getByTestId, container } = render(
      <ChavrutaGroupRoomWorkspace
        open
        onClose={vi.fn()}
        room={makeMockRoom()}
        passageContext={{
          tractateId: 'berakhot',
          tractateNameHe: 'ברכות',
          dafId: '2a',
          folioLabel: 'Berakhot 2a',
          gemaraTextHe: '',
          rashiTextHe: '',
          tosafotTextHe: '',
          marginalia: [],
        } as unknown as ChavrutaPassageContext}
        getPdfCanvas={() => null}
        uiLang="ka"
      />
    );

    const root = getByTestId('chavruta-group-room-active');
    expect(root.getAttribute('dir')).toBe('ltr');
    expect(container.textContent).toContain('კამერა');
    expect(container.textContent).toContain('მიკროფონი');
    expect(container.textContent).toContain('გასვლა');
    expect(container.textContent).toContain('კარგი კავშირი');
  });

  it('renders mobile header, 3 tabs, actions sheet, backup invite switcher, and error backup link', () => {
    const errorRoom = {
      ...makeMockRoom(),
      connectionStatus: 'error' as const,
      errorMessage: 'WebSocket failed',
    };
    const { getByTestId, queryByTestId } = render(
      <ChavrutaGroupRoomWorkspace
        open
        onClose={vi.fn()}
        room={errorRoom}
        passageContext={{
          tractateId: 'berakhot',
          tractateNameHe: 'ברכות',
          dafId: '2a',
          folioLabel: 'Berakhot 2a',
          gemaraTextHe: '',
          rashiTextHe: '',
          tosafotTextHe: '',
          marginalia: [],
        } as unknown as ChavrutaPassageContext}
        getPdfCanvas={() => null}
        uiLang="ka"
      />
    );

    expect(getByTestId('chavruta-mobile-header')).toBeTruthy();
    expect(getByTestId('chavruta-mobile-tabs')).toBeTruthy();
    expect(getByTestId('chavruta-notice-backup-link')).toBeTruthy();

    fireEvent.click(getByTestId('chavruta-mobile-tab-participants'));
    expect(getByTestId('chavruta-invite-mode-primary')).toBeTruthy();
    expect(getByTestId('chavruta-invite-mode-backup')).toBeTruthy();
    fireEvent.click(getByTestId('chavruta-invite-mode-backup'));
    const inviteInput = getByTestId('chavruta-room-invite-card').querySelector('input');
    expect(inviteInput?.value).toContain('workers.dev');

    expect(queryByTestId('chavruta-mobile-actions-sheet')).toBeNull();
    fireEvent.click(getByTestId('chavruta-mobile-actions-btn'));
    expect(getByTestId('chavruta-mobile-actions-sheet')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(queryByTestId('chavruta-mobile-actions-sheet')).toBeNull();
  });
});
