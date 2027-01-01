export interface WebVttCue {
  startMs: number;
  endMs: number;
  text: string;
}

function parseTimestamp(raw: string): number | null {
  const match = raw
    .trim()
    .match(/^(?:(\d+):)?(\d{2}):(\d{2})[.](\d{3})$/);
  if (!match) {
    return null;
  }
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millis = Number(match[4]);
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
}

export function parseWebVtt(raw: string): WebVttCue[] {
  const cues: WebVttCue[] = [];
  const blocks = raw.replace(/^\uFEFF/, '').split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).filter((line) => line.trim() !== '');
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex < 0) {
      continue;
    }
    const [startRaw, endRaw] = lines[timingIndex]!.split('-->');
    const startMs = parseTimestamp(startRaw ?? '');
    const endToken = (endRaw ?? '').trim().split(/\s+/)[0] ?? '';
    const endMs = parseTimestamp(endToken);
    if (startMs == null || endMs == null) {
      continue;
    }
    const text = lines
      .slice(timingIndex + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!text) {
      continue;
    }
    cues.push({ startMs, endMs, text });
  }
  return cues;
}

export function cueTextAt(cues: WebVttCue[], positionMs: number): string | null {
  const match = cues.find(
    (cue) => positionMs >= cue.startMs && positionMs < cue.endMs,
  );
  return match?.text ?? null;
}
