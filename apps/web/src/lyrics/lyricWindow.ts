import type { LyricLine } from '@karaokej/shared';

export interface LyricWindow {
  previous: string | null;
  current: string | null;
  next: string | null;
}

export function lyricWindow(
  lines: LyricLine[],
  positionMs: number,
): LyricWindow {
  if (lines.length === 0) {
    return { previous: null, current: null, next: null };
  }
  let index = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]!.timeMs <= positionMs) {
      index = i;
    } else {
      break;
    }
  }
  if (index < 0) {
    return {
      previous: null,
      current: null,
      next: lines[0]?.text ?? null,
    };
  }
  return {
    previous: lines[index - 1]?.text ?? null,
    current: lines[index]?.text ?? null,
    next: lines[index + 1]?.text ?? null,
  };
}
