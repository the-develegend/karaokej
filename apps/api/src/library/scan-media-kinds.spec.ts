import { describe, expect, it } from 'vitest';
import { parseScanMediaKinds } from '@karaokej/shared';

describe('parseScanMediaKinds', () => {
  it('defaults to audio and movies', () => {
    expect(parseScanMediaKinds(undefined)).toEqual(['audio', 'movie']);
    expect(parseScanMediaKinds([])).toEqual(['audio', 'movie']);
  });

  it('keeps a single requested category', () => {
    expect(parseScanMediaKinds(['movie'])).toEqual(['movie']);
    expect(parseScanMediaKinds(['audio'])).toEqual(['audio']);
  });

  it('drops unknown values', () => {
    expect(parseScanMediaKinds(['movie', 'books', 'audio', 'movie'])).toEqual([
      'movie',
      'audio',
    ]);
  });
});
