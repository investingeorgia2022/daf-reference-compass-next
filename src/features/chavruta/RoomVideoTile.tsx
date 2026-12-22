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
    ? 'ring-2 ring-[#E4CFA3]/80 border-[#C69E4B]/70 shadow-[0_0_20px_rgba(198,158,75,0.28)]'
    : participant.hasRabbiFloor
      ? 'ring-2 ring-[#E4CFA3]/90 border-[#C69E4B]/80 shadow-[0_0_22px_rgba(198,158,75,0.34)]'
      : isActiveSpeaker
        ? 'ring-2 ring-[#DEC078]/85 border-[#C69E4B]/75 shadow-[0_0_18px_rgba(222,192,120,0.32)]'
        : participant.isSpotlight
          ? 'ring-1 ring-[#C69E4B]/65 border-[#C69E4B]/50'
          : 'border-[#C69E4B]/30 hover:border-[#E4CFA3]/55';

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
      className={`group relative overflow-hidden rounded-xl border ${
        isScreenShare ? 'bg-[#08090C]' : 'bg-[#111318]'
      } transition-[border-color,box-shadow] duration-150 ${highlightRing} ${
        compact ? 'aspect-video min-h-[82px]' : 'aspect-video min-h-[108px]'
      } ${onClick ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E4CFA3]' : ''}`}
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
        <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_35%_22%,rgba(198,158,75,0.16)_0%,rgba(22,24,30,0.96)_48%,rgba(9,10,13,0.99)_100%)]">
          <div
            className={`flex items-center justify-center rounded-full border border-[#C69E4B]/55 bg-[radial-gradient(circle_at_32%_26%,#323640_0%,#181B22_62%,#0B0C0F_100%)] font-semibold tracking-wide text-[#F6EFE0] shadow-[0_4px_14px_rgba(0,0,0,0.55),0_0_12px_rgba(198,158,75,0.18),inset_0_1px_2px_rgba(228,207,163,0.35)] ${
              compact ? 'h-9 w-9 text-[11px]' : 'h-12 w-12 text-sm'
            }`}
          >
            {initials}
          </div>
        </div>
      )}

      {/* Top indicators */}
      {(participant.handRaisedAt || participant.hasRabbiFloor || participant.screenSharing || isScreenShare) && (
        <div className="pointer-events-none absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            {participant.handRaisedAt && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#E4CFA3]/55 bg-[#121419]/90 px-2 py-0.5 text-[9.5px] font-semibold text-[#E4CFA3] shadow-[0_0_8px_rgba(198,158,75,0.28)]">
                <Hand className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                <span>{s.handBadge}</span>
              </span>
            )}
            {(isScreenShare || participant.screenSharing) && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#C69E4B]/45 bg-[#121419]/90 px-2 py-0.5 text-[9.5px] font-semibold text-[#DFC27C]">
                <MonitorUp className="h-2.5 w-2.5 shrink-0 text-[#DEC078]" aria-hidden="true" />
                <span>{isScreenShare ? s.screenShareBadge : s.screenBadge}</span>
              </span>
            )}
          </div>
          {participant.hasRabbiFloor && !isScreenShare && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#C69E4B]/45 bg-[#121419]/90 px-2 py-0.5 text-[9.5px] font-semibold text-[#E4CFA3]">
              <Sparkles className="h-2.5 w-2.5 shrink-0 text-[#E4CFA3]" aria-hidden="true" />
              <span>{s.withRabbiBadge}</span>
            </span>
          )}
        </div>
      )}

      {/* Bottom contrast scrim with display name & state icons */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-[#06070A]/92 via-[#06070A]/50 to-transparent px-2 pt-5 pb-1.5">
        <div className="flex min-w-0 items-center gap-1 text-[10.5px] font-medium text-[#F6EFE0]">
          {participant.role === 'host' && (
            <Crown className="h-3 w-3 shrink-0 text-[#DEC078]" aria-label={s.hostRole} />
          )}
          {participant.role === 'cohost' && (
            <Shield className="h-3 w-3 shrink-0 text-[#E4CFA3]" aria-label={s.cohostRole} />
          )}
          <span className="truncate">
            {participant.name}
            {isSelf ? ` (${s.you})` : ''}
          </span>
        </div>
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
            participant.muted
              ? 'bg-[#3D141B]/85 border border-rose-400/45'
              : 'bg-[#1F232C]/85 border border-[#C69E4B]/55'
          }`}
          aria-label={participant.muted ? s.mutedLabel : s.unmutedLabel}
        >
          {participant.muted ? (
            <MicOff className="h-2.5 w-2.5 text-rose-300" aria-hidden="true" />
          ) : (
            <Mic className="h-2.5 w-2.5 text-[#E4CFA3]" aria-hidden="true" />
          )}
        </span>
      </div>
    </div>
  );
};
