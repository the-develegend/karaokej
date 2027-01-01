import { readdir } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import type {
  MovieAudioStreamDto,
  MovieSubtitleStreamDto,
} from '@karaokej/shared';
import { normalizeMovieLanguage } from './movie-language';
import type {
  ProbedAudioStream,
  ProbedSubtitleStream,
  VideoProbe,
} from './video-playback';
import { subtitleKindForCodec } from './video-playback';

const SIDECAR_TEXT_EXTENSIONS = new Set(['.srt', '.ass', '.ssa', '.vtt']);
const SIDECAR_IMAGE_EXTENSIONS = new Set(['.sup', '.idx']);
const SIDECAR_DIR_NAMES = new Set(['subs', 'subtitles']);
const SIDECAR_LANGUAGE_SKIP = new Set([
  'sdh',
  'hi',
  'cc',
  'forced',
  'full',
  'sub',
  'subs',
]);
const NAMED_LANGUAGES: Record<string, string> = {
  english: 'en',
  german: 'de',
  japanese: 'ja',
  french: 'fr',
  spanish: 'es',
  italian: 'it',
  dutch: 'nl',
  swedish: 'sv',
  danish: 'da',
  norwegian: 'no',
  finnish: 'fi',
  portuguese: 'pt',
  russian: 'ru',
  chinese: 'zh',
  korean: 'ko',
};

export function audioStreamId(index: number): string {
  return `a:${index}`;
}

export function embeddedSubtitleId(index: number): string {
  return `s:${index}`;
}

export function sidecarSubtitleId(relativePath: string): string {
  return `f:${relativePath.replace(/\\/g, '/')}`;
}

export function parseAudioStreamId(id: string | null | undefined): number | null {
  const match = id?.trim().match(/^a:(\d+)$/);
  return match ? Number(match[1]) : null;
}

export function parseEmbeddedSubtitleId(
  id: string | null | undefined,
): number | null {
  const match = id?.trim().match(/^s:(\d+)$/);
  return match ? Number(match[1]) : null;
}

export function parseSidecarSubtitleId(
  id: string | null | undefined,
): string | null {
  const match = id?.trim().match(/^f:(.+)$/);
  return match?.[1] ? match[1] : null;
}

export function languageFromSidecarName(name: string): string | null {
  const stem = name.slice(0, name.length - extname(name).length);
  const tokens = stem.split(/[.\s_\-()[\],]+/).filter(Boolean);
  for (const token of [...tokens].reverse()) {
    const key = token.toLowerCase();
    if (SIDECAR_LANGUAGE_SKIP.has(key)) {
      continue;
    }
    const named = NAMED_LANGUAGES[key];
    if (named) {
      return named;
    }
    const normalized = normalizeMovieLanguage(token);
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

export function sidecarKindForName(name: string): 'text' | 'image' | null {
  const ext = extname(name).toLowerCase();
  if (SIDECAR_TEXT_EXTENSIONS.has(ext)) {
    return 'text';
  }
  if (SIDECAR_IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  return null;
}

export function toAudioStreamDto(stream: ProbedAudioStream): MovieAudioStreamDto {
  return {
    id: audioStreamId(stream.index),
    index: stream.index,
    language: normalizeMovieLanguage(stream.language),
    title: stream.title?.trim() || null,
    codec: stream.codec,
    channels: stream.channels,
    default: stream.default,
  };
}

export function toEmbeddedSubtitleDto(
  stream: ProbedSubtitleStream,
): MovieSubtitleStreamDto {
  return {
    id: embeddedSubtitleId(stream.index),
    source: 'embedded',
    index: stream.index,
    language: normalizeMovieLanguage(stream.language),
    title: stream.title?.trim() || null,
    codec: stream.codec,
    default: stream.default,
    kind: stream.kind,
  };
}

export function defaultAudioStream(
  streams: MovieAudioStreamDto[],
): MovieAudioStreamDto | null {
  return streams.find((stream) => stream.default) ?? streams[0] ?? null;
}

export function defaultSubtitleStream(
  streams: MovieSubtitleStreamDto[],
  preferredLanguage?: string | null,
): MovieSubtitleStreamDto | null {
  const marked = streams.find((stream) => stream.default);
  if (marked) {
    return marked;
  }
  if (preferredLanguage) {
    const match = streams.find((stream) => stream.language === preferredLanguage);
    if (match) {
      return match;
    }
  }
  return streams[0] ?? null;
}

export function resolveAudioStream(
  streams: MovieAudioStreamDto[],
  requestedId: string | null | undefined,
): MovieAudioStreamDto | null {
  if (requestedId) {
    const match = streams.find((stream) => stream.id === requestedId);
    if (match) {
      return match;
    }
  }
  return defaultAudioStream(streams);
}

export function resolveSubtitleStream(
  streams: MovieSubtitleStreamDto[],
  requestedId: string | null | undefined,
  preferredLanguage?: string | null,
): MovieSubtitleStreamDto | null {
  if (requestedId === 'off') {
    return null;
  }
  if (requestedId) {
    const match = streams.find((stream) => stream.id === requestedId);
    if (match) {
      return match;
    }
  }
  return defaultSubtitleStream(streams, preferredLanguage);
}

export function selectedAudioNeedsRemux(
  probe: VideoProbe,
  selected: MovieAudioStreamDto | null,
): boolean {
  const fallback = defaultAudioStream(
    (probe.audioStreams ?? []).map(toAudioStreamDto),
  );
  return Boolean(selected && fallback && selected.id !== fallback.id);
}

function sidecarMatchesVideo(sidecarName: string, videoFileName: string): boolean {
  const videoStem = videoFileName
    .slice(0, videoFileName.length - extname(videoFileName).length)
    .toLowerCase();
  const sidecarStem = sidecarName
    .slice(0, sidecarName.length - extname(sidecarName).length)
    .toLowerCase();
  return sidecarStem === videoStem || sidecarStem.startsWith(`${videoStem}.`);
}

async function collectSidecarFiles(
  folderPath: string,
  relativeDir = '',
): Promise<string[]> {
  const absoluteDir = relativeDir ? join(folderPath, relativeDir) : folderPath;
  let entries;
  try {
    entries = await readdir(absoluteDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries) {
    const relativePath = relativeDir
      ? `${relativeDir}/${entry.name}`
      : entry.name;
    if (entry.isFile() && sidecarKindForName(entry.name)) {
      found.push(relativePath.replace(/\\/g, '/'));
      continue;
    }
    if (
      entry.isDirectory() &&
      !relativeDir &&
      SIDECAR_DIR_NAMES.has(entry.name.toLowerCase())
    ) {
      found.push(...(await collectSidecarFiles(folderPath, entry.name)));
    }
  }
  return found.sort((a, b) => a.localeCompare(b));
}

export async function listSidecarSubtitles(
  folderPath: string,
  videoFileName: string,
): Promise<MovieSubtitleStreamDto[]> {
  const files = await collectSidecarFiles(folderPath);
  const matching = files.filter((relativePath) =>
    sidecarMatchesVideo(relativePath.split('/').pop() ?? relativePath, videoFileName),
  );
  const chosen = matching.length > 0 ? matching : files;
  return chosen.map((relativePath) => {
    const name = relativePath.split('/').pop() ?? relativePath;
    const kind = sidecarKindForName(name) ?? 'text';
    return {
      id: sidecarSubtitleId(relativePath),
      source: 'sidecar' as const,
      index: null,
      language: languageFromSidecarName(name),
      title: name.slice(0, name.length - extname(name).length),
      codec: extname(name).slice(1).toLowerCase() || null,
      default: false,
      kind,
    };
  });
}

export function resolveSidecarPath(
  folderPath: string,
  relativePath: string,
): string | null {
  const absolute = resolve(folderPath, relativePath);
  const root = resolve(folderPath);
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (absolute !== root && !absolute.startsWith(prefix)) {
    return null;
  }
  const rel = relative(root, absolute);
  if (!rel || rel.startsWith('..')) {
    return null;
  }
  return absolute;
}

export function subtitleKindFromSidecarCodec(
  codec: string | null,
): 'text' | 'image' {
  if (!codec) {
    return 'text';
  }
  if (codec === 'idx' || codec === 'sup') {
    return 'image';
  }
  return subtitleKindForCodec(codec);
}
