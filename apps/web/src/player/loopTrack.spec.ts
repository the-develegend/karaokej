import { describe, expect, it } from 'vitest';
import {
  didMediaLoopWrap,
  shouldSkipLoopRestartSeek,
  shouldUseNativeTrackLoop,
} from './loopTrack';

describe('didMediaLoopWrap', () => {
  it('detects a wrap from the end of the track back to the start', () => {
    expect(
      didMediaLoopWrap({
        previousTimeSec: 4.9,
        currentTimeSec: 0.05,
        durationSec: 5,
      }),
    ).toBe(true);
  });

  it('ignores ordinary forward playback and mid-track seeks', () => {
    expect(
      didMediaLoopWrap({
        previousTimeSec: 1.2,
        currentTimeSec: 1.4,
        durationSec: 5,
      }),
    ).toBe(false);
    expect(
      didMediaLoopWrap({
        previousTimeSec: 4.9,
        currentTimeSec: 2,
        durationSec: 5,
      }),
    ).toBe(false);
  });
});

describe('shouldSkipLoopRestartSeek', () => {
  it('skips the redundant seek after the element already looped locally', () => {
    expect(
      shouldSkipLoopRestartSeek({
        loopTrack: true,
        trackChanged: false,
        positionMs: 0,
        currentTimeSec: 0.08,
        paused: false,
      }),
    ).toBe(true);
  });

  it('still seeks when restarting from later in the track', () => {
    expect(
      shouldSkipLoopRestartSeek({
        loopTrack: true,
        trackChanged: false,
        positionMs: 0,
        currentTimeSec: 12,
        paused: false,
      }),
    ).toBe(false);
  });
});

describe('shouldUseNativeTrackLoop', () => {
  it('uses native looping for songs and single-file movies', () => {
    expect(shouldUseNativeTrackLoop({ loopTrack: true })).toBe(true);
    expect(
      shouldUseNativeTrackLoop({
        loopTrack: true,
        mediaKind: 'movie',
        partCount: 1,
      }),
    ).toBe(true);
  });

  it('keeps split movies on the part-aware restart path', () => {
    expect(
      shouldUseNativeTrackLoop({
        loopTrack: true,
        mediaKind: 'movie',
        partCount: 2,
      }),
    ).toBe(false);
    expect(shouldUseNativeTrackLoop({ loopTrack: false })).toBe(false);
  });
});
