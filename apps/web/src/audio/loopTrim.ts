const SILENCE_THRESHOLD = 0.002;

export interface LoopRegionSec {
  loopStart: number;
  loopEnd: number;
}

export function samplesToSeconds(sample: number, sampleRate: number): number {
  return sample / sampleRate;
}

/** Pick loop points from manual ms overrides or by trimming trailing/leading silence. */
export function resolveLoopRegion(
  buffer: AudioBuffer,
  manualStartMs: number | null,
  manualEndMs: number | null,
): LoopRegionSec {
  const sampleRate = buffer.sampleRate;
  const totalSamples = buffer.length;
  const durationSec = totalSamples / sampleRate;

  if (manualStartMs == null && manualEndMs == null) {
    const trimmed = detectSilenceTrim(buffer, SILENCE_THRESHOLD);
    const loopStart = samplesToSeconds(trimmed.startSample, sampleRate);
    const loopEnd = samplesToSeconds(trimmed.endSample, sampleRate);
    if (loopEnd - loopStart > 0.01) {
      return { loopStart, loopEnd };
    }
    return { loopStart: 0, loopEnd: durationSec };
  }

  const loopStart =
    manualStartMs != null ? Math.max(0, manualStartMs) / 1000 : 0;
  const loopEnd =
    manualEndMs != null ? Math.min(durationSec, manualEndMs / 1000) : durationSec;
  return { loopStart, loopEnd };
}

export function detectSilenceTrim(
  buffer: AudioBuffer,
  threshold: number,
): { startSample: number; endSample: number } {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;

  let startSample = 0;
  outerStart: for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < channels; ch++) {
      if (Math.abs(buffer.getChannelData(ch)[i]!) > threshold) {
        startSample = i;
        break outerStart;
      }
    }
  }

  let endSample = length;
  outerEnd: for (let i = length - 1; i >= startSample; i--) {
    for (let ch = 0; ch < channels; ch++) {
      if (Math.abs(buffer.getChannelData(ch)[i]!) > threshold) {
        endSample = i + 1;
        break outerEnd;
      }
    }
  }

  if (endSample <= startSample) {
    return { startSample: 0, endSample: length };
  }
  return { startSample, endSample };
}

export function validateLoopRegionSec(
  durationSec: number,
  region: LoopRegionSec,
): boolean {
  if (!(durationSec > 0)) {
    return false;
  }
  if (region.loopStart < 0 || region.loopEnd > durationSec + 0.001) {
    return false;
  }
  return region.loopEnd - region.loopStart > 0.01;
}