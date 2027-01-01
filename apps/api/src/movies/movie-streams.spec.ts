import { describe, expect, it } from 'vitest';
import {
  defaultSubtitleStream,
  languageFromSidecarName,
  resolveSidecarPath,
  resolveSubtitleStream,
  sidecarSubtitleId,
} from './movie-streams';

describe('languageFromSidecarName', () => {
  it('reads ISO and named language tokens from sidecar filenames', () => {
    expect(languageFromSidecarName('Movie.en.srt')).toBe('en');
    expect(languageFromSidecarName('English Full.srt')).toBe('en');
    expect(languageFromSidecarName('English SDH.srt')).toBe('en');
    expect(languageFromSidecarName('Movie.ger.srt')).toBe('de');
  });
});

describe('resolveSubtitleStream', () => {
  const streams = [
    {
      id: 's:2',
      source: 'embedded' as const,
      index: 2,
      language: 'en',
      title: 'English',
      codec: 'subrip',
      default: true,
      kind: 'text' as const,
    },
    {
      id: sidecarSubtitleId('English SDH.srt'),
      source: 'sidecar' as const,
      index: null,
      language: 'en',
      title: 'English SDH',
      codec: 'srt',
      default: false,
      kind: 'text' as const,
    },
  ];

  it('uses the default subtitle track unless Off is requested', () => {
    expect(defaultSubtitleStream(streams)?.id).toBe('s:2');
    expect(resolveSubtitleStream(streams, undefined)?.id).toBe('s:2');
    expect(resolveSubtitleStream(streams, 'off')).toBeNull();
    expect(resolveSubtitleStream(streams, 'f:English SDH.srt')?.id).toBe(
      'f:English SDH.srt',
    );
  });
});

describe('resolveSidecarPath', () => {
  it('rejects paths that leave the movie folder', () => {
    expect(resolveSidecarPath('/movies/Alien', '../secret.srt')).toBeNull();
    expect(resolveSidecarPath('/movies/Alien', 'English.srt')).toBe(
      '/movies/Alien/English.srt',
    );
  });
});
