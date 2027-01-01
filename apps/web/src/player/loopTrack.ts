import type { TrackDto, VideoPlaybackMode } from '@karaokej/shared';

/** Detect a native media-element loop wrap from a backward time jump near the ends. */
export function didMediaLoopWrap(input: {
  previousTimeSec: number;
  currentTimeSec: number;
  durationSec: number;
}): boolean {
  if (!(input.durationSec > 0)) {
    return false;
  }
  return (
    input.previousTimeSec >= input.durationSec - 0.75 &&
    input.currentTimeSec <= 0.75 &&
    input.currentTimeSec < input.previousTimeSec
  );
}

/**
 * After a local loop restart the server bumps seekSeq to position 0.
 * Seeking again would hitch playback that already wrapped in the element.
 */
export function shouldSkipLoopRestartSeek(input: {
  loopTrack: boolean;
  trackChanged: boolean;
  positionMs: number;
  currentTimeSec: number;
  paused: boolean;
}): boolean {
  return (
    input.loopTrack &&
    !input.trackChanged &&
    !input.paused &&
    input.positionMs <= 750 &&
    input.currentTimeSec <= 0.75
  );
}

export function shouldUseNativeTrackLoop(input: {
  loopTrack: boolean;
  mediaKind?: string | null;
  partCount?: number | null;
  playbackMode?: VideoPlaybackMode | null;
}): boolean {
  if (!input.loopTrack) {
    return false;
  }
  if (input.mediaKind === 'movie' && (input.partCount ?? 1) > 1) {
    return false;
  }
  if (input.mediaKind === 'movie' && input.playbackMode === 'transcode') {
    return false;
  }
  return true;
}

export function shouldUseSampleAccurateBufferLoop(input: {
  loopTrack: boolean;
  track: TrackDto | null | undefined;
}): boolean {
  if (!input.loopTrack || !input.track) {
    return false;
  }
  if (!input.track.sampleAccurateLoop) {
    return false;
  }
  if (input.track.mediaKind === 'movie' && (input.track.partCount ?? 1) > 1) {
    return false;
  }
  if (input.track.mediaKind === 'movie') {
    return false;
  }
  return true;
}

/** Detect a wrap inside a sample-accurate loop region. */
export function didBufferLoopWrap(input: {
  previousPositionSec: number;
  currentPositionSec: number;
  loopStartSec: number;
  loopEndSec: number;
}): boolean {
  const length = input.loopEndSec - input.loopStartSec;
  if (!(length > 0)) {
    return false;
  }
  return (
    input.previousPositionSec >= input.loopEndSec - 0.05 &&
    input.currentPositionSec <= input.loopStartSec + 0.05 &&
    input.currentPositionSec < input.previousPositionSec
  );
}
