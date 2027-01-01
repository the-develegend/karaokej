import { describe, expect, it } from 'vitest';
import { movieTitleFromFolder, parseMovieNfo } from './movie-nfo';

describe('parseMovieNfo', () => {
  it('reads title, year, genres, runtime, and rating', () => {
    const parsed = parseMovieNfo(`<?xml version="1.0"?>
      <movie>
        <title>12 Years a Slave</title>
        <year>2013</year>
        <genre>Drama</genre>
        <genre>History</genre>
        <runtime>134</runtime>
        <rating>8.1</rating>
        <plot>A free man is abducted.</plot>
      </movie>`);
    expect(parsed).toEqual({
      title: '12 Years a Slave',
      year: 2013,
      plot: 'A free man is abducted.',
      genres: ['Drama', 'History'],
      runtimeMinutes: 134,
      rating: 8,
      language: null,
    });
  });

  it('reads the default audio stream language', () => {
    const parsed = parseMovieNfo(`<movie>
      <title>12 Years a Slave</title>
      <fileinfo>
        <streamdetails>
          <video><language>und</language></video>
          <audio>
            <language>eng</language>
            <default>True</default>
          </audio>
        </streamdetails>
      </fileinfo>
    </movie>`);
    expect(parsed.language).toBe('eng');
  });

  it('falls back to premiered when year is missing', () => {
    expect(parseMovieNfo('<movie><premiered>1979-05-25</premiered></movie>').year).toBe(
      1979,
    );
  });

  it('returns empty metadata for blank xml', () => {
    expect(parseMovieNfo('')).toEqual({
      title: null,
      year: null,
      plot: null,
      genres: [],
      runtimeMinutes: null,
      rating: null,
      language: null,
    });
  });
});

describe('movieTitleFromFolder', () => {
  it('uses the folder name when nfo is missing', () => {
    expect(movieTitleFromFolder('Alien (1979)')).toBe('Alien (1979)');
  });
});
