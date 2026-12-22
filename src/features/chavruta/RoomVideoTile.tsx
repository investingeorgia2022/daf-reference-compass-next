import React, { useEffect, useRef } from 'react';
import { Crown, Hand, Mic, MicOff, MonitorUp, Shield, Sparkles } from 'lucide-react';
import {
  getParticipantInitials,
  type RoomParticipant,
} from './roomTypes';
import { getRoomStrings } from './chavrutaRoomI18n';

export interface AttachableVideoTrack {
  attach: (element: HTMLMediaElement) => HTMLMediaElement;
  detach: (element: HTMLMediaElement) => HTMLMediaElement[] | void;
  sid?: string | undefined;
}

export interface RoomVideoTileProps {
  participant: RoomParticipant;
  isSelf: boolean;
  isActiveSpeaker: boolean;
  videoStream?: MediaStream | null | undefined;
  videoTrack?: MediaStreamTrack | null | undefined;
  livekitTrack?: AttachableVideoTrack | null | undefined;
  isScreenShare?: boolean;
  compact?: boolean;
  lang?: string;
  onClick?: (() => void) | undefined;
}

export const RoomVideoTile: React.FC<RoomVideoTileProps> = ({
  participant,
  isSelf,
  isActiveSpeaker,
  videoStream,
  videoTrack,
  livekitTrack,
  isScreenShare = false,
  compact = false,
  lang,
  onClick,
}) => {
  const s = getRoomStrings(lang);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Prefer actual live track/stream presence so lagging room-ws media:state flags
  // never hide an active remote LiveKit video track.
  const hasLiveMedia = Boolean(livekitTrack || videoStream || videoTrack);
  const hasVideo = isScreenShare
    ? hasLiveMedia
    : hasLiveMedia && (Boolean(livekitTrack) || participant.videoOn || Boolean(videoStream));

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (!hasVideo) {
      el.srcObject = null;
      return;
    }

    if (livekitTrack) {
      // Clear any previous direct srcObject before handing the element to LiveKit
      el.srcObject = null;
      try {
        livekitTrack.attach(el);
        const playResult = el.play();
        if (playResult && typeof playResult.catch === 'function') {
          void playResult.catch((err) => {
            console.warn(
              `[chavruta-lk] video_play_blocked ${JSON.stringify({
                participantId: participant.id,
                isSelf,
                isScreenShare,
                name: err instanceof Error ? err.name : 'unknown',
              })}`
            );
          });
        }
        console.info(
          `[chavruta-lk] video_attach_ok ${JSON.stringify({
            participantId: participant.id,
            isSelf,
            isScreenShare,
            trackSid: livekitTrack.sid ?? null,
            readyState: el.readyState,
            width: el.videoWidth,
            height: el.videoHeight,
          })}`
        );
      } catch (err) {
        console.warn(
          `[chavruta-lk] video_attach_failed ${JSON.stringify({
            participantId: participant.id,
            isSelf,
            isScreenShare,
            error: err instanceof Error ? err.message : String(err),
          })}`
        );
      }
      return () => {
        try {
          livekitTrack.detach(el);
        } catch {
          // ignore detach race
        }
      };
    }

    if (videoStream) {
      el.srcObject = videoStream;
    } else if (videoTrack) {
      el.srcObject = new MediaStream([videoTrack]);
    }
    const fallbackPlay = el.play();
    if (fallbackPlay && typeof fallbackPlay.catch === 'function') {
      void fallbackPlay.catch(() => undefined);
    }
    return () => {
      if (el) el.srcObject = null;
    };
  }, [hasVideo, isScreenShare, isSelf, livekitTrack, participant.id, videoStream, videoTrack]);

  const highlightRing = isScreenShare
    ? 'ring-2 ring-sky-400/80 border-sky-300/60 shadow-[0_0_24px_rgba(56,189,248,0.22)]'
    : participant.hasRabbiFloor
      ? 'ring-2 ring-amber-400/85 border-amber-300/65 shadow-[0_0_22px_rgba(251,191,36,0.2)]'
      : isActiveSpeaker
        ? 'ring-2 ring-cyan-400/85 border-cyan-300/65 shadow-[0_0_22px_rgba(34,211,238,0.24)]'
        : participant.isSpotlight
          ? 'ring-1 ring-sky-300/65 border-sky-300/45'
          : 'border-sky-300/20 hover:border-sky-300/40';

  const initials = getParticipantInitials(participant.name);

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      data-testid={isScreenShare ? `room-screen-tile-${participant.id}` : `room-tile-${participant.id}`}
      className={`group relative overflow-hidden rounded-2xl border backdrop-blur-md ${
        isScreenShare ? 'bg-[#040a1a]/90' : 'bg-[#081530]/80'
      } transition-[border-color,box-shadow] duration-150 ${highlightRing} ${
        compact ? 'aspect-video min-h-[96px]' : 'aspect-video min-h-[124px]'
      } ${onClick ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300' : ''}`}
    >
      {hasVideo ? (
        <video
          ref={videoRef}
          // Remote audio plays via separate attached <audio> elements in useChavrutaRoom;
          // keeping <video> muted guarantees reliable autoplay on Chrome/Safari/iOS.
          muted
          playsInline
          autoPlay
          className={`h-full w-full ${
            isScreenShare ? 'object-contain bg-black' : `object-cover ${isSelf ? '-scale-x-100' : ''}`
          }`}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_25%,rgba(56,189,248,0.2)_0%,rgba(8,21,48,0.96)_68%)]">
          <div
            className={`flex items-center justify-center rounded-full border border-sky-300/35 bg-[#10254f]/90 font-semibold tracking-wide text-sky-50 shadow-[0_0_24px_rgba(56,189,248,0.18)] ${
              compact ? 'h-10 w-10 text-xs' : 'h-14 w-14 text-base'
            }`}
          >
            {initials}
          </div>
        </div>
      )}

      {/* Top indicators */}
      {(participant.handRaisedAt || participant.hasRabbiFloor || participant.screenSharing || isScreenShare) && (
        <div className="pointer-events-none absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            {participant.handRaisedAt && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-[#07122a]/80 px-2 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-md">
                <Hand className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{s.handBadge}</span>
              </span>
            )}
            {(isScreenShare || participant.screenSharing) && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/45 bg-sky-950/85 px-2 py-0.5 text-[10px] font-semibold text-sky-100 backdrop-blur-md">
                <MonitorUp className="h-3 w-3 shrink-0 text-sky-300" aria-hidden="true" />
                <span>{isScreenShare ? s.screenShareBadge : s.screenBadge}</span>
              </span>
            )}
          </div>
          {participant.hasRabbiFloor && !isScreenShare && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-[#07122a]/80 px-2 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-md">
              <Sparkles className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
              <span>{s.withRabbiBadge}</span>
            </span>
          )}
        </div>
      )}

      {/* Bottom contrast scrim with display name & state icons */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-[#030918]/90 via-[#030918]/45 to-transparent px-2.5 pt-6 pb-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-white">
          {participant.role === 'host' && (
            <Crown className="h-3 w-3 shrink-0 text-amber-300" aria-label={s.hostRole} />
          )}
          {participant.role === 'cohost' && (
            <Shield className="h-3 w-3 shrink-0 text-sky-300" aria-label={s.cohostRole} />
          )}
          <span className="truncate">
            {participant.name}
            {isSelf ? ` (${s.you})` : ''}
          </span>
        </div>
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full backdrop-blur-sm ${
            participant.muted
              ? 'bg-rose-500/25 border border-rose-400/35'
              : 'bg-sky-400/20 border border-sky-300/35'
          }`}
          aria-label={participant.muted ? s.mutedLabel : s.unmutedLabel}
        >
          {participant.muted ? (
            <MicOff className="h-3 w-3 text-rose-300" aria-hidden="true" />
          ) : (
            <Mic className="h-3 w-3 text-sky-200" aria-hidden="true" />
          )}
        </span>
      </div>
    </div>
  );
};
