import { describe, expect, it } from 'vitest';
import { lyricWindow } from './lyricWindow';

const lines = [
  { timeMs: 1000, text: 'One' },
  { timeMs: 2000, text: 'Two' },
  { timeMs: 3000, text: 'Three' },
];

describe('lyricWindow', () => {
  it('shows the next line before the first timestamp', () => {
    expect(lyricWindow(lines, 0)).toEqual({
      previous: null,
      current: null,
      next: 'One',
    });
  });

  it('returns previous, current, and next around the playhead', () => {
    expect(lyricWindow(lines, 2000)).toEqual({
      previous: 'One',
      current: 'Two',
      next: 'Three',
    });
  });
});
