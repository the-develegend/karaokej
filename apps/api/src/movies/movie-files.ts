import { extname } from 'node:path';
import type { VideoFormat } from '@karaokej/shared';

export const VIDEO_EXTENSIONS: Record<string, VideoFormat> = {
  '.mp4': 'mp4',
  '.mkv': 'mkv',
  '.avi': 'avi',
  '.mpg': 'mpg',
  '.mpeg': 'mpeg',
  '.m4v': 'm4v',
  '.wmv': 'wmv',
  '.mov': 'mov',
  '.webm': 'webm',
};

export const MOVIE_POSTER_NAMES = ['poster.jpg', 'poster.png', 'folder.jpg'] as const;

const SKIP_MOVIE_DIR_NAMES = new Set([
  'subs',
  'subtitles',
  'sample',
  'proof',
  'audio_ts',
  'video_ts',
  'bdmv',
]);

const RAR_PART_RE = /\.(rar|r\d{2}|rev)$/i;

export function isVideoFileName(name: string): boolean {
  return Boolean(VIDEO_EXTENSIONS[extname(name).toLowerCase()]);
}

export function videoFormatForName(name: string): VideoFormat | null {
  return VIDEO_EXTENSIONS[extname(name).toLowerCase()] ?? null;
}

export function isSkippedMovieDir(name: string): boolean {
  return SKIP_MOVIE_DIR_NAMES.has(name.toLowerCase());
}

export function isRarPartName(name: string): boolean {
  return RAR_PART_RE.test(name);
}

export function pickMoviePosterName(fileNames: string[]): string | null {
  const lower = new Map(fileNames.map((name) => [name.toLowerCase(), name]));
  for (const candidate of MOVIE_POSTER_NAMES) {
    const match = lower.get(candidate);
    if (match) {
      return match;
    }
  }
  return null;
}

const SAMPLE_NAME_RE = /(?:^|[.\s_-])sample(?:[.\s_-]|$)/i;
const EXTRA_NAME_RE = /(?:^|[.\s_-])(trailer|extra|extras|featurette)(?:[.\s_-]|$)/i;

export function isIgnorableVideoName(name: string): boolean {
  return SAMPLE_NAME_RE.test(name) || EXTRA_NAME_RE.test(name);
}

interface PartMatch {
  index: number;
  total: number | null;
}

function parsePartToken(name: string): PartMatch | null {
  const stem = name.slice(0, name.length - extname(name).length);
  const cd = stem.match(/(?:^|[.\s_(-])(?:cd|disc|disk|part)\s*0*(\d+)(?:\s*(?:of|\/)\s*0*(\d+))?(?:$|[.\s_)-])/i);
  if (cd) {
    return {
      index: Number(cd[1]),
      total: cd[2] ? Number(cd[2]) : null,
    };
  }
  const of = stem.match(/(?:^|[.\s_(-])0*(\d+)\s*of\s*0*(\d+)(?:$|[.\s_)-])/i);
  if (of) {
    return { index: Number(of[1]), total: Number(of[2]) };
  }
  return null;
}

export interface MovieVideoCandidate {
  name: string;
  sizeBytes: number;
}

/**
 * Choose ordered movie parts. Split names (CD1/CD2, 1of2/2of2) become parts.
 * Otherwise the largest remaining non-sample file is the single part.
 */
export function selectMovieParts(
  files: MovieVideoCandidate[],
): MovieVideoCandidate[] {
  const usable = files.filter(
    (file) => isVideoFileName(file.name) && !isIgnorableVideoName(file.name),
  );
  if (usable.length === 0) {
    return [];
  }
  const parsed = usable
    .map((file) => ({ file, part: parsePartToken(file.name) }))
    .filter((entry) => entry.part != null) as Array<{
    file: MovieVideoCandidate;
    part: PartMatch;
  }>;
  if (parsed.length >= 2) {
    const indexes = new Set(parsed.map((entry) => entry.part.index));
    if (indexes.size === parsed.length) {
      return parsed
        .slice()
        .sort((a, b) => a.part.index - b.part.index)
        .map((entry) => entry.file);
    }
  }
  return [
    usable.slice().sort((a, b) => b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name))[0]!,
  ];
}

export function movieCataloguePath(folderName: string): string {
  return `movie/${folderName.replace(/\\/g, '/')}`;
}

export function movieFolderFromCataloguePath(relativePath: string): string | null {
  const normalized = relativePath.replace(/\\/g, '/');
  if (!normalized.startsWith('movie/')) {
    return null;
  }
  const folder = normalized.slice('movie/'.length);
  return folder || null;
}
