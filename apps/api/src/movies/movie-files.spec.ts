import { describe, expect, it } from 'vitest';
import {
  isRarPartName,
  isSkippedMovieDir,
  movieCataloguePath,
  pickMoviePosterName,
  selectMovieParts,
} from './movie-files';

describe('pickMoviePosterName', () => {
  it('prefers poster.jpg, then poster.png, then folder.jpg', () => {
    expect(pickMoviePosterName(['folder.jpg', 'poster.png', 'poster.jpg'])).toBe(
      'poster.jpg',
    );
    expect(pickMoviePosterName(['folder.jpg', 'poster.png'])).toBe('poster.png');
    expect(pickMoviePosterName(['folder.jpg'])).toBe('folder.jpg');
    expect(pickMoviePosterName(['cover.jpg'])).toBeNull();
  });
});

describe('selectMovieParts', () => {
  it('orders CD1/CD2 parts', () => {
    expect(
      selectMovieParts([
        { name: 'Movie (CD2).mpg', sizeBytes: 20 },
        { name: 'Movie (CD1).mpg', sizeBytes: 10 },
      ]).map((file) => file.name),
    ).toEqual(['Movie (CD1).mpg', 'Movie (CD2).mpg']);
  });

  it('orders 1of2/2of2 parts', () => {
    expect(
      selectMovieParts([
        { name: 'Abbuzze! (2of2).avi', sizeBytes: 10 },
        { name: 'Abbuzze! (1of2).avi', sizeBytes: 20 },
      ]).map((file) => file.name),
    ).toEqual(['Abbuzze! (1of2).avi', 'Abbuzze! (2of2).avi']);
  });

  it('picks the largest remaining file when names are not split parts', () => {
    expect(
      selectMovieParts([
        { name: 'sample.mkv', sizeBytes: 5 },
        { name: 'feature.mkv', sizeBytes: 50 },
        { name: 'trailer.mkv', sizeBytes: 8 },
      ]).map((file) => file.name),
    ).toEqual(['feature.mkv']);
  });
});

describe('skipped movie layouts', () => {
  it('skips DVD and sidecar folders', () => {
    expect(isSkippedMovieDir('VIDEO_TS')).toBe(true);
    expect(isSkippedMovieDir('Subs')).toBe(true);
    expect(isSkippedMovieDir('Sample')).toBe(true);
  });

  it('detects rar parts', () => {
    expect(isRarPartName('movie.rar')).toBe(true);
    expect(isRarPartName('movie.r00')).toBe(true);
    expect(isRarPartName('movie.mkv')).toBe(false);
  });

  it('builds a stable catalogue path', () => {
    expect(movieCataloguePath('Alien (1979)')).toBe('movie/Alien (1979)');
  });
});
