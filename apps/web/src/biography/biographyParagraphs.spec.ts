import { describe, expect, it } from 'vitest';
import {
  biographyParagraphs,
  splitBiographySentences,
} from './biographyParagraphs';

describe('biographyParagraphs', () => {
  it('returns no paragraphs for blank text', () => {
    expect(biographyParagraphs('   \n')).toEqual([]);
  });

  it('keeps a short biography as one paragraph', () => {
    expect(
      biographyParagraphs('Pearl Jam is an American rock band formed in 1990.'),
    ).toEqual(['Pearl Jam is an American rock band formed in 1990.']);
  });

  it('preserves stored paragraph breaks', () => {
    const text =
      'First paragraph stays together.\n\nSecond paragraph also stays together.';
    expect(biographyParagraphs(text)).toEqual([
      'First paragraph stays together.',
      'Second paragraph also stays together.',
    ]);
  });

  it('treats a single stored newline as a paragraph break', () => {
    const text =
      "Paul Simon is a singer-songwriter.\nSimon's fame began with Simon & Garfunkel.";
    expect(biographyParagraphs(text)).toEqual([
      'Paul Simon is a singer-songwriter.',
      "Simon's fame began with Simon & Garfunkel.",
    ]);
  });

  it('splits a long blob on sentence boundaries', () => {
    const text = [
      'Nirvana was formed in Aberdeen, Washington, in 1987.',
      'Nirvana went through a succession of drummers, the longest-lasting being Dave Grohl.',
      'Despite releasing only three studio albums, Nirvana is regarded as one of the most influential rock bands.',
      'In the late 1980s Nirvana established itself as part of the Seattle grunge scene.',
      'The band developed a sound that relied on dynamic contrasts.',
      'After signing to DGC Records, Nirvana found unexpected success with Nevermind.',
    ].join(' ');

    const paragraphs = biographyParagraphs(text);
    expect(paragraphs.length).toBeGreaterThan(1);
    expect(paragraphs.join(' ')).toBe(text);
    for (const paragraph of paragraphs) {
      expect(paragraph.endsWith('.')).toBe(true);
    }
  });

  it('does not split on abbreviations or initials', () => {
    expect(
      splitBiographySentences(
        'The release of St. Anger alienated many fans. Metallica sold albums in the U.S. In 2012 they formed a label.',
      ),
    ).toEqual([
      'The release of St. Anger alienated many fans.',
      'Metallica sold albums in the U.S. In 2012 they formed a label.',
    ]);
  });

  it('splits a missing space after a sentence end', () => {
    expect(splitBiographySentences('They reunited in 2010.Though brief, it worked.')).toEqual([
      'They reunited in 2010.',
      'Though brief, it worked.',
    ]);
  });
});
