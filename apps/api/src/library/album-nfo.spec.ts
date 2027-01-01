import { describe, expect, it } from 'vitest';
import { parseAlbumNfo } from './album-nfo';

describe('parseAlbumNfo', () => {
  it('reads review text', () => {
    expect(
      parseAlbumNfo(`<album>
        <title>Arrival</title>
        <review>ABBA's fourth studio album.</review>
      </album>`),
    ).toEqual({ review: "ABBA's fourth studio album." });
  });

  it('falls back to plot when review is missing', () => {
    expect(parseAlbumNfo('<album><plot>A short album note.</plot></album>')).toEqual({
      review: 'A short album note.',
    });
  });

  it('prefers review over plot', () => {
    expect(
      parseAlbumNfo(
        '<album><review>The review.</review><plot>The plot.</plot></album>',
      ),
    ).toEqual({ review: 'The review.' });
  });

  it('returns null for blank xml', () => {
    expect(parseAlbumNfo('')).toEqual({ review: null });
  });
});
