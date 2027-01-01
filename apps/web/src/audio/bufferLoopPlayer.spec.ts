import { describe, expect, it, vi } from 'vitest';
import { BufferLoopPlayer } from './bufferLoopPlayer';

function fakeContext(): AudioContext {
  return {
    currentTime: 0,
    sampleRate: 48_000,
    state: 'running',
    destination: {},
    createGain: () =>
      ({
        gain: { value: 1 },
        connect: vi.fn(),
      }) as unknown as GainNode,
    createBufferSource: () =>
      ({
        buffer: null as AudioBuffer | null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        disconnect: vi.fn(),
        onended: null as (() => void) | null,
      }) as unknown as AudioBufferSourceNode,
  } as unknown as AudioContext;
}

const track = {
  id: 1,
  relativePath: 'loop.mp3',
  title: 'Loop',
  artist: null,
  album: null,
  albumArtist: null,
  trackNo: null,
  durationMs: 1_000,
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

describe('BufferLoopPlayer', () => {
  it('loads, seeks, and releases the decoded buffer', async () => {
    const ctx = fakeContext();
  const samples = new Float32Array(48_000).fill(0.25);
    const buffer = {
      length: samples.length,
      duration: 1,
      sampleRate: 48_000,
      numberOfChannels: 1,
      getChannelData: () => samples,
    } as unknown as AudioBuffer;

    const player = new BufferLoopPlayer(ctx, {
      fetch: vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(8),
      }),
      decodeAudioData: vi.fn().mockResolvedValue(buffer),
      now: () => 0,
    });

    await expect(player.loadFromUrl('/audio', track)).resolves.toBe(true);
    expect(player.isReady()).toBe(true);
    player.seek(250);
    player.play();
    expect(player.getPositionMs()).toBeGreaterThanOrEqual(0);
    player.pause();
    player.release();
    expect(player.isReady()).toBe(false);
  });
});