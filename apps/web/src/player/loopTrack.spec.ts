import { describe, expect, it } from 'vitest';
import {
  didBufferLoopWrap,
  didMediaLoopWrap,
  shouldSkipLoopRestartSeek,
  shouldUseNativeTrackLoop,
  shouldUseSampleAccurateBufferLoop,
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
        playbackMode: 'direct',
      }),
    ).toBe(true);
    expect(
      shouldUseNativeTrackLoop({
        loopTrack: true,
        mediaKind: 'movie',
        partCount: 1,
        playbackMode: 'remux',
      }),
    ).toBe(true);
  });

  it('does not use native looping for transcoded single-file movies', () => {
    expect(
      shouldUseNativeTrackLoop({
        loopTrack: true,
        mediaKind: 'movie',
        partCount: 1,
        playbackMode: 'transcode',
      }),
    ).toBe(false);
  });

  it('detects buffer loop wraps inside the trim region', () => {
    expect(
      didBufferLoopWrap({
        previousPositionSec: 4.98,
        currentPositionSec: 0.02,
        loopStartSec: 0,
        loopEndSec: 5,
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

describe('shouldUseSampleAccurateBufferLoop', () => {
  const baseTrack = {
    id: 1,
    relativePath: 'a.mp3',
    title: 'A',
    artist: null,
    album: null,
    albumArtist: null,
    trackNo: null,
    durationMs: 5_000,
    format: 'mp3' as const,
    lyricStatus: 'missing' as const,
    lyricSource: null,
    rating: null,
    year: null,
    genres: [],
    metadataStatus: 'ready' as const,
    audioVersion: 1,
    karaokeStemStatus: null,
    coverGroup: null,
    coverVersion: null,
    coverStatus: 'pending' as const,
    musicbrainzArtistId: null,
    tags: [],
    libraryPlacement: 'organized' as const,
    sampleAccurateLoop: true,
    loopStartMs: null,
    loopEndMs: null,
  };

  it('uses the buffer path only when loop track is on and the flag is set', () => {
    expect(
      shouldUseSampleAccurateBufferLoop({ loopTrack: true, track: baseTrack }),
    ).toBe(true);
    expect(
      shouldUseSampleAccurateBufferLoop({
        loopTrack: false,
        track: baseTrack,
      }),
    ).toBe(false);
    expect(
      shouldUseSampleAccurateBufferLoop({
        loopTrack: true,
        track: { ...baseTrack, sampleAccurateLoop: false },
      }),
    ).toBe(false);
  });
});
