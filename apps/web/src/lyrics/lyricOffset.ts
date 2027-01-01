export const LYRIC_OFFSET_STEP_MS = 500;

/** Positive offset delays lyric display; negative offset shows lyrics earlier. */
export function lyricDisplayPositionMs(
  positionMs: number,
  offsetMs: number,
): number {
  return positionMs - offsetMs;
}

export function stepLyricOffsetMs(offsetMs: number, steps: number): number {
  return offsetMs + steps * LYRIC_OFFSET_STEP_MS;
}

export function formatLyricOffset(offsetMs: number): string {
  const seconds = offsetMs / 1000;
  if (seconds === 0) {
    return '0.0 s';
  }
  const sign = seconds > 0 ? '+' : '−';
  return `${sign}${Math.abs(seconds).toFixed(1)} s`;
}
