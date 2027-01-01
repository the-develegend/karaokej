import { describe, expect, it } from 'vitest';
import {
  detectSilenceTrim,
  resolveLoopRegion,
  validateLoopRegionSec,
} from './loopTrim';

function makeBuffer(samples: Float32Array, sampleRate = 48_000): AudioBuffer {
  const buffer = {
    length: samples.length,
    duration: samples.length / sampleRate,
    sampleRate,
    numberOfChannels: 1,
    getChannelData: () => samples,
    copyFromChannel: () => undefined,
    copyToChannel: () => undefined,
  } as unknown as AudioBuffer;
  return buffer;
}

describe('loopTrim', () => {
  it('trims leading and trailing silence when manual points are unset', () => {
    const data = new Float32Array(10);
    data[2] = 0.5;
    data[3] = 0.4;
    data[4] = 0.3;
    const buffer = makeBuffer(data, 10);
    const region = resolveLoopRegion(buffer, null, null);
    expect(region.loopStart).toBeCloseTo(0.2);
    expect(region.loopEnd).toBeCloseTo(0.5);
  });

  it('honors manual loop points in milliseconds', () => {
    const data = new Float32Array(1_000).fill(0.1);
    const buffer = makeBuffer(data, 1_000);
    const region = resolveLoopRegion(buffer, 100, 500);
    expect(region.loopStart).toBeCloseTo(0.1);
    expect(region.loopEnd).toBeCloseTo(0.5);
  });

  it('validates loop regions against duration', () => {
    expect(
      validateLoopRegionSec(1, { loopStart: 0.1, loopEnd: 0.9 }),
    ).toBe(true);
    expect(
      validateLoopRegionSec(1, { loopStart: 0.9, loopEnd: 0.1 }),
    ).toBe(false);
  });

  it('detects silence bounds on stereo-free mono buffers', () => {
    const data = new Float32Array([0, 0, 0.2, 0.1, 0, 0]);
    expect(detectSilenceTrim(makeBuffer(data, 6), 0.05)).toEqual({
      startSample: 2,
      endSample: 4,
    });
  });
});