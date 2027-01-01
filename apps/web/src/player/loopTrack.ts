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
}): boolean {
  if (!input.loopTrack) {
    return false;
  }
  if (input.mediaKind === 'movie' && (input.partCount ?? 1) > 1) {
    return false;
  }
  return true;
}
