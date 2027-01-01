import { describe, expect, it } from 'vitest';
import {
  formatLyricOffset,
  lyricDisplayPositionMs,
  LYRIC_OFFSET_STEP_MS,
  stepLyricOffsetMs,
} from './lyricOffset';

describe('lyricDisplayPositionMs', () => {
  it('leaves playback position unchanged when the offset is zero', () => {
    expect(lyricDisplayPositionMs(12_000, 0)).toBe(12_000);
  });

  it('delays lyric lookup when the offset is positive', () => {
    expect(lyricDisplayPositionMs(12_000, 500)).toBe(11_500);
  });

  it('advances lyric lookup when the offset is negative', () => {
    expect(lyricDisplayPositionMs(12_000, -500)).toBe(12_500);
  });
});

describe('stepLyricOffsetMs', () => {
  it('moves the offset by half-second steps', () => {
    expect(stepLyricOffsetMs(0, 1)).toBe(LYRIC_OFFSET_STEP_MS);
    expect(stepLyricOffsetMs(500, -1)).toBe(0);
    expect(stepLyricOffsetMs(-500, -1)).toBe(-1000);
  });
});

describe('formatLyricOffset', () => {
  it('formats zero, delayed, and advanced offsets', () => {
    expect(formatLyricOffset(0)).toBe('0.0 s');
    expect(formatLyricOffset(500)).toBe('+0.5 s');
    expect(formatLyricOffset(-1500)).toBe('−1.5 s');
  });
});
