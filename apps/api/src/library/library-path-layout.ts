import { basename, dirname, extname, join } from 'node:path';

const UNKNOWN_ARTIST_FOLDER = 'Unknown Artist';
const SINGLES_ALBUM_FOLDER = 'Singles';
const ILLEGAL_SEGMENT = /[\\/:*?"<>|]/g;
const PLAYLISTS_FOLDER = 'Playlists';

export interface LibraryLayoutMetadata {
  title: string;
  artist: string | null;
  albumArtist: string | null;
  album: string | null;
  year: number | null;
  trackNo: number | null;
  fileExtension: string;
}

export type LibraryLayoutField =
  | 'title'
  | 'year'
  | 'mainLibraryPath'
  | 'path';

export interface LibraryLayoutValidationError {
  field: LibraryLayoutField;
  message: string;
}

export function trimMetadata(value: string | null | undefined): string | null {
  if (value == null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function sanitizePathSegment(segment: string): string {
  let out = segment.replace(ILLEGAL_SEGMENT, '').trim();
  while (out.endsWith('.') || out.endsWith(' ')) {
    out = out.slice(0, -1);
  }
  return out;
}

export function artistFolderName(
  albumArtist: string | null,
  artist: string | null,
): string {
  const chosen = trimMetadata(albumArtist) ?? trimMetadata(artist);
  if (!chosen) {
    return UNKNOWN_ARTIST_FOLDER;
  }
  return sanitizePathSegment(chosen);
}

export function isUnknownArtistFolder(artistFolder: string): boolean {
  return artistFolder === UNKNOWN_ARTIST_FOLDER;
}

export function letterFolderForArtist(artistFolder: string): string {
  if (isUnknownArtistFolder(artistFolder)) {
    return '';
  }
  const first = artistFolder.charAt(0);
  if (/[a-zA-Z]/.test(first)) {
    return first.toUpperCase();
  }
  if (/[0-9]/.test(first)) {
    return first;
  }
  return '#';
}

/** Whole years only. Accepts numbers, numeric strings, and sqlite bigints. */
export function normalizeLayoutYear(value: unknown): number | null {
  if (typeof value === 'bigint') {
    if (value <= 0n || value > 9999n) {
      return null;
    }
    return Number(value);
  }
  if (typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 9999) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d{1,4}$/.test(trimmed)) {
      return null;
    }
    const year = Number(trimmed);
    return year > 0 && year <= 9999 ? year : null;
  }
  return null;
}

export function albumFolderName(
  album: string | null,
  year: unknown,
): string | null {
  const trimmedAlbum = trimMetadata(album);
  if (!trimmedAlbum) {
    return SINGLES_ALBUM_FOLDER;
  }
  const normalizedYear = normalizeLayoutYear(year);
  if (normalizedYear == null) {
    return null;
  }
  const albumSegment = sanitizePathSegment(trimmedAlbum);
  return `${normalizedYear} - ${albumSegment}`;
}

export function formatTrackFileName(
  title: string,
  trackNo: number | null,
  extensionWithDot: string,
): string {
  const safeTitle = sanitizePathSegment(title.trim());
  const ext =
    extensionWithDot.startsWith('.') || extensionWithDot === ''
      ? extensionWithDot
      : `.${extensionWithDot}`;
  if (trackNo != null && Number.isInteger(trackNo) && trackNo > 0) {
    const padded =
      trackNo >= 100
        ? String(trackNo)
        : String(trackNo).padStart(2, '0');
    return `${padded} - ${safeTitle}${ext}`;
  }
  return `${safeTitle}${ext}`;
}

export function validateLibraryLayoutMetadata(
  metadata: LibraryLayoutMetadata,
  mainLibraryConfigured: boolean,
): LibraryLayoutValidationError[] {
  const errors: LibraryLayoutValidationError[] = [];
  const title = trimMetadata(metadata.title);
  if (!title) {
    errors.push({ field: 'title', message: 'Title is required to move the file' });
  }
  if (!mainLibraryConfigured) {
    errors.push({
      field: 'mainLibraryPath',
      message: 'Configure a main library folder in Settings',
    });
  }
  const album = trimMetadata(metadata.album);
  if (album && normalizeLayoutYear(metadata.year) == null) {
    errors.push({
      field: 'year',
      message: 'Year is required when an album is set',
    });
  }
  if (title) {
    const built = buildLibraryRelativeSegments({
      ...metadata,
      title,
    });
    if (!built) {
      errors.push({
        field: 'path',
        message: 'Metadata cannot build a valid library path',
      });
    } else if (segmentIsPlaylists(built)) {
      errors.push({
        field: 'path',
        message: 'Cannot move files into the Playlists folder',
      });
    }
  }
  return errors;
}

function segmentIsPlaylists(segments: string[]): boolean {
  return segments.some(
    (segment) => segment.replace(/\\/g, '/') === PLAYLISTS_FOLDER,
  );
}

/** Path segments relative to the main library root (no leading slash). */
export function buildLibraryRelativeSegments(
  metadata: LibraryLayoutMetadata,
): string[] | null {
  const title = trimMetadata(metadata.title);
  if (!title) {
    return null;
  }
  const artistFolder = artistFolderName(
    trimMetadata(metadata.albumArtist),
    trimMetadata(metadata.artist),
  );
  const albumFolder = albumFolderName(
    metadata.album,
    metadata.year,
  );
  if (!albumFolder) {
    return null;
  }
  const fileName = formatTrackFileName(
    title,
    metadata.trackNo,
    metadata.fileExtension,
  );
  if (!fileName || fileName === metadata.fileExtension) {
    return null;
  }
  if (isUnknownArtistFolder(artistFolder)) {
    return [UNKNOWN_ARTIST_FOLDER, albumFolder, fileName];
  }
  const letter = letterFolderForArtist(artistFolder);
  if (!letter) {
    return null;
  }
  return [letter, artistFolder, albumFolder, fileName];
}

export function buildLibraryRelativePath(
  metadata: LibraryLayoutMetadata,
): string | null {
  const segments = buildLibraryRelativeSegments(metadata);
  if (!segments) {
    return null;
  }
  return segments.join('/');
}

/** Compare library paths regardless of slash style. Windows paths ignore case. */
export function sameLibraryFilePath(left: string, right: string): boolean {
  const normalize = (value: string) =>
    value.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '');
  const a = normalize(left);
  const b = normalize(right);
  if (a === b) {
    return true;
  }
  return process.platform === 'win32' && a.toLowerCase() === b.toLowerCase();
}

/**
 * Pick a destination that does not collide with a different file.
 * The track's own file is not a collision: it is already at that path.
 */
export function chooseMoveTarget(
  canonicalAbsolute: string,
  sourceAbsolute: string,
  exists: (candidate: string) => boolean,
): {
  ok: true;
  targetAbsolute: string;
  conflict: boolean;
  alreadyInPlace: boolean;
} | { ok: false } {
  if (sameLibraryFilePath(canonicalAbsolute, sourceAbsolute)) {
    return {
      ok: true,
      targetAbsolute: sourceAbsolute,
      conflict: false,
      alreadyInPlace: true,
    };
  }
  const occupiedByOther = (candidate: string) =>
    exists(candidate) && !sameLibraryFilePath(candidate, sourceAbsolute);
  if (!occupiedByOther(canonicalAbsolute)) {
    return {
      ok: true,
      targetAbsolute: canonicalAbsolute,
      conflict: false,
      alreadyInPlace: false,
    };
  }
  let suffix = 2;
  for (;;) {
    const candidate = withConflictSuffix(canonicalAbsolute, suffix);
    if (!occupiedByOther(candidate)) {
      const sourceIsCandidate = sameLibraryFilePath(candidate, sourceAbsolute);
      return {
        ok: true,
        targetAbsolute: sourceIsCandidate ? sourceAbsolute : candidate,
        conflict: !sourceIsCandidate,
        alreadyInPlace: sourceIsCandidate,
      };
    }
    suffix += 1;
    if (suffix > 500) {
      return { ok: false };
    }
  }
}

export function withConflictSuffix(
  absolutePath: string,
  suffixIndex: number,
): string {
  const directory = dirname(absolutePath);
  const base = basename(absolutePath);
  const ext = extname(base);
  const stem = base.slice(0, base.length - ext.length);
  const nextStem = suffixIndex <= 1 ? stem : `${stem} (${suffixIndex})`;
  return join(directory, `${nextStem}${ext}`);
}
