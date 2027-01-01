import { describe, expect, it } from 'vitest';
import { cueTextAt, parseWebVtt } from './webvtt';

describe('parseWebVtt', () => {
  it('reads cue timings and strips markup', () => {
    const cues = parseWebVtt(`WEBVTT

00:00:01.000 --> 00:00:03.500
Hello <i>there</i>

00:01:02.000 --> 00:01:04.000
Second line
`);
    expect(cues).toEqual([
      { startMs: 1000, endMs: 3500, text: 'Hello there' },
      { startMs: 62000, endMs: 64000, text: 'Second line' },
    ]);
    expect(cueTextAt(cues, 1500)).toBe('Hello there');
    expect(cueTextAt(cues, 4000)).toBeNull();
  });

  it('reads ffmpeg timestamps without hours', () => {
    const cues = parseWebVtt(`WEBVTT

01:08.235 --> 01:10.362
"Quit part-time job"
`);
    expect(cues).toEqual([
      { startMs: 68235, endMs: 70362, text: '"Quit part-time job"' },
    ]);
  });
});
