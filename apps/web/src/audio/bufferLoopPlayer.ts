import type { TrackDto } from '@karaokej/shared';
import { resolveLoopRegion, validateLoopRegionSec, type LoopRegionSec } from './loopTrim';

export interface BufferLoopPlayerHooks {
  fetch?: typeof fetch;
  decodeAudioData?: (ctx: AudioContext, data: ArrayBuffer) => Promise<AudioBuffer>;
  now?: () => number;
}

export class BufferLoopPlayer {
  private context: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private region: LoopRegionSec = { loopStart: 0, loopEnd: 0 };
  private source: AudioBufferSourceNode | null = null;
  readonly output: GainNode;
  private volume = 1;
  private playing = false;
  private anchorContextTime = 0;
  private anchorPositionSec = 0;
  private readonly fetchImpl: typeof fetch;
  private readonly decodeImpl: (ctx: AudioContext, data: ArrayBuffer) => Promise<AudioBuffer>;
  private readonly now: () => number;

  constructor(context: AudioContext, hooks: BufferLoopPlayerHooks = {}) {
    this.context = context;
    this.output = context.createGain();
    this.output.gain.value = this.volume;
    this.fetchImpl = hooks.fetch ?? fetch.bind(globalThis);
    this.decodeImpl =
      hooks.decodeAudioData ??
      ((ctx, data) => ctx.decodeAudioData(data.slice(0)));
    this.now = hooks.now ?? (() => performance.now());
  }

  isReady(): boolean {
    return this.buffer != null;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getLoopRegion(): LoopRegionSec {
    return this.region;
  }

  async loadFromUrl(
    url: string,
    track: TrackDto,
  ): Promise<boolean> {
    const ctx = this.context;
    if (!ctx) {
      return false;
    }
    this.releaseBuffer();
    try {
      const response = await this.fetchImpl(url);
      if (!response.ok) {
        return false;
      }
      const data = await response.arrayBuffer();
      const buffer = await this.decodeImpl(ctx, data);
      this.region = resolveLoopRegion(
        buffer,
        track.loopStartMs,
        track.loopEndMs,
      );
      const durationSec = buffer.duration;
      if (!validateLoopRegionSec(durationSec, this.region)) {
        return false;
      }
      this.buffer = buffer;
      this.anchorPositionSec = this.region.loopStart;
      this.playing = false;
      return true;
    } catch {
      return false;
    }
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.output) {
      this.output.gain.value = volume;
    }
  }

  play(): void {
    if (!this.buffer || !this.context || this.playing) {
      return;
    }
    this.startSourceAt(this.anchorPositionSec);
    this.playing = true;
  }

  pause(): void {
    if (!this.playing) {
      return;
    }
    this.anchorPositionSec = this.getPositionSec();
    this.stopSource();
    this.playing = false;
  }

  seek(positionMs: number): void {
    if (!this.buffer) {
      return;
    }
    const targetSec = Math.max(0, positionMs / 1000);
    const { loopStart, loopEnd } = this.region;
    const clamped =
      targetSec <= loopStart
        ? loopStart
        : targetSec >= loopEnd
          ? loopEnd - 0.001
          : targetSec;
    this.anchorPositionSec = clamped;
    if (this.playing) {
      this.startSourceAt(clamped);
    }
  }

  getPositionSec(): number {
    if (!this.buffer || !this.context) {
      return 0;
    }
    if (!this.playing) {
      return this.anchorPositionSec;
    }
    const { loopStart, loopEnd } = this.region;
    const loopLen = loopEnd - loopStart;
    const elapsed = this.context.currentTime - this.anchorContextTime;
    const inLoop = ((this.anchorPositionSec - loopStart) + elapsed) % loopLen;
    return loopStart + inLoop;
  }

  getPositionMs(): number {
    return Math.round(this.getPositionSec() * 1000);
  }

  release(): void {
    this.pause();
    this.releaseBuffer();
    this.context = null;
  }

  private releaseBuffer(): void {
    this.stopSource();
    this.buffer = null;
    this.region = { loopStart: 0, loopEnd: 0 };
    this.anchorPositionSec = 0;
  }

  private startSourceAt(positionSec: number): void {
    const ctx = this.context;
    const buffer = this.buffer;
    if (!ctx || !buffer) {
      return;
    }
    this.stopSource();
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.loopStart = this.region.loopStart;
    node.loopEnd = this.region.loopEnd;
    node.connect(this.output!);
    const offset = Math.min(
      Math.max(positionSec, this.region.loopStart),
      this.region.loopEnd - 0.0001,
    );
    node.start(0, offset);
    this.source = node;
    this.anchorContextTime = ctx.currentTime;
    this.anchorPositionSec = offset;
    node.onended = () => {
      if (this.source === node) {
        this.source = null;
      }
    };
  }

  private stopSource(): void {
    if (!this.source) {
      return;
    }
    try {
      this.source.stop();
    } catch {
      /* already stopped */
    }
    try {
      this.source.disconnect();
    } catch {
      /* ignore */
    }
    this.source = null;
  }
}