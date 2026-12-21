import React, { useEffect, useRef } from 'react';
import { Crown, Hand, Mic, MicOff, MonitorUp, Shield, Sparkles } from 'lucide-react';
import {
  getParticipantInitials,
  type RoomParticipant,
} from './roomTypes';

export interface RoomVideoTileProps {
  participant: RoomParticipant;
  isSelf: boolean;
  isActiveSpeaker: boolean;
  videoStream?: MediaStream | null | undefined;
  videoTrack?: MediaStreamTrack | null | undefined;
  isScreenShare?: boolean;
  compact?: boolean;
  onClick?: (() => void) | undefined;
}

export const RoomVideoTile: React.FC<RoomVideoTileProps> = ({
  participant,
  isSelf,
  isActiveSpeaker,
  videoStream,
  videoTrack,
  isScreenShare = false,
  compact = false,
  onClick,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideo = isScreenShare
    ? Boolean(videoStream || videoTrack)
    : participant.videoOn && Boolean(videoStream || videoTrack);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (!hasVideo) {
      el.srcObject = null;
      return;
    }
    if (videoStream) {
      el.srcObject = videoStream;
    } else if (videoTrack) {
      el.srcObject = new MediaStream([videoTrack]);
    }
    void el.play().catch(() => undefined);
    return () => {
      if (el) el.srcObject = null;
    };
  }, [hasVideo, videoStream, videoTrack]);

  const highlightRing = isScreenShare
    ? 'ring-2 ring-sky-400/75 border-sky-300/60'
    : participant.hasRabbiFloor
      ? 'ring-2 ring-amber-400/90 border-amber-300/70'
      : isActiveSpeaker
        ? 'ring-2 ring-emerald-400/80 border-emerald-300/60'
        : participant.isSpotlight
          ? 'ring-1 ring-amber-300/60 border-amber-300/45'
          : 'border-amber-200/18';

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
        isScreenShare ? 'bg-[#05080f]' : 'bg-[#0c1220]'
      } transition-[border-color,box-shadow] duration-150 ${highlightRing} ${
        compact ? 'aspect-video min-h-[96px]' : 'aspect-video min-h-[124px]'
      } ${onClick ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300' : ''}`}
    >
      {hasVideo ? (
        <video
          ref={videoRef}
          muted={isSelf || isScreenShare}
          playsInline
          autoPlay
          className={`h-full w-full ${
            isScreenShare ? 'object-contain' : `object-cover ${isSelf ? '-scale-x-100' : ''}`
          }`}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_25%,rgba(197,155,63,0.16)_0%,rgba(12,18,32,0.98)_68%)]">
          <div
            className={`flex items-center justify-center rounded-full border border-amber-300/35 bg-[#151d30] font-semibold tracking-wide text-amber-100 ${
              compact ? 'h-10 w-10 text-xs' : 'h-14 w-14 text-base'
            }`}
          >
            {initials}
          </div>
        </div>
      )}

      {/* Top indicators (paired icon + accessible title/label) */}
      {(participant.handRaisedAt || participant.hasRabbiFloor || participant.screenSharing || isScreenShare) && (
        <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1 pointer-events-none">
          <div className="flex items-center gap-1">
            {participant.handRaisedAt && (
              <span className="inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-sm">
                <Hand className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>ხელი</span>
              </span>
            )}
            {(isScreenShare || participant.screenSharing) && (
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-950/85 border border-sky-400/45 px-1.5 py-0.5 text-[10px] font-semibold text-sky-100 backdrop-blur-sm">
                <MonitorUp className="h-3 w-3 shrink-0 text-sky-300" aria-hidden="true" />
                <span>{isScreenShare ? 'ეკრანის გაზიარება' : 'ეკრანი'}</span>
              </span>
            )}
          </div>
          {participant.hasRabbiFloor && !isScreenShare && (
            <span className="inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-sm">
              <Sparkles className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
              <span>რაბისთან</span>
            </span>
          )}
        </div>
      )}

      {/* Bottom contrast scrim with display name & state icons */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 pt-5 pb-1.5">
        <div className="flex min-w-0 items-center gap-1 text-[11px] font-medium text-white">
          {participant.role === 'host' && (
            <Crown className="h-3 w-3 shrink-0 text-amber-300" aria-label="Host" />
          )}
          {participant.role === 'cohost' && (
            <Shield className="h-3 w-3 shrink-0 text-sky-300" aria-label="Co-host" />
          )}
          <span className="truncate">
            {participant.name}
            {isSelf ? ' (თქვენ)' : ''}
          </span>
        </div>
        <span
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-black/55"
          aria-label={participant.muted ? 'Muted' : 'Unmuted'}
        >
          {participant.muted ? (
            <MicOff className="h-3 w-3 text-rose-300" aria-hidden="true" />
          ) : (
            <Mic className="h-3 w-3 text-emerald-300" aria-hidden="true" />
          )}
        </span>
      </div>
    </div>
  );
};
