import type {
  MovieAudioStreamDto,
  MovieSubtitleStreamDto,
} from '@karaokej/shared';
import { formatMovieLanguage } from '../format';

function joinLabel(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join(' · ');
}

export function movieAudioStreamLabel(
  stream: MovieAudioStreamDto,
  ordinal: number,
): string {
  const language = formatMovieLanguage(stream.language);
  const title = stream.title?.trim() || null;
  if (language && title && title.toLowerCase() !== language.toLowerCase()) {
    return joinLabel([language, title]);
  }
  return language || title || `Audio ${ordinal}`;
}

export function movieSubtitleStreamLabel(
  stream: MovieSubtitleStreamDto,
  ordinal: number,
): string {
  const language = formatMovieLanguage(stream.language);
  const title = stream.title?.trim() || null;
  if (language && title && title.toLowerCase() !== language.toLowerCase()) {
    return joinLabel([language, title]);
  }
  return language || title || `Subtitle ${ordinal}`;
}
