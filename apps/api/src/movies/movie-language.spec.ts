import { describe, expect, it } from 'vitest';
import {
  languageFromMovieFolder,
  normalizeMovieLanguage,
  resolveMovieLanguage,
} from './movie-language';

describe('normalizeMovieLanguage', () => {
  it('maps ISO 639-2 and folder aliases to short codes', () => {
    expect(normalizeMovieLanguage('eng')).toBe('en');
    expect(normalizeMovieLanguage('deu')).toBe('de');
    expect(normalizeMovieLanguage('jp')).toBe('ja');
    expect(normalizeMovieLanguage('fas')).toBe('fa');
    expect(normalizeMovieLanguage('EN')).toBe('en');
  });

  it('ignores unknown stream languages', () => {
    expect(normalizeMovieLanguage('und')).toBeNull();
    expect(normalizeMovieLanguage('undefined')).toBeNull();
  });
});

describe('languageFromMovieFolder', () => {
  it('reads a trailing language tag', () => {
    expect(languageFromMovieFolder('Alien (1979) (en)')).toBe('en');
    expect(
      languageFromMovieFolder('(T)Raumschiff Surprise - Periode 1 (2004) (de)'),
    ).toBe('de');
    expect(languageFromMovieFolder('13 Assassins (2010) (jp)')).toBe('ja');
  });

  it('ignores folders without a language tag', () => {
    expect(languageFromMovieFolder('12 Years a Slave (2013)')).toBeNull();
    expect(languageFromMovieFolder('Fight Club (1999) (undefined)')).toBeNull();
  });
});

describe('resolveMovieLanguage', () => {
  it('prefers nfo audio language over the folder tag', () => {
    expect(
      resolveMovieLanguage({
        nfoLanguage: 'eng',
        folderName: 'Example (2000) (de)',
      }),
    ).toBe('en');
  });

  it('falls back to the folder tag', () => {
    expect(
      resolveMovieLanguage({
        nfoLanguage: null,
        folderName: 'Example (2000) (de)',
      }),
    ).toBe('de');
  });
});
