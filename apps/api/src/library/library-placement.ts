import { extname } from 'node:path';
import { LibraryPlacement } from '@karaokej/shared';
import {
  buildLibraryRelativePath,
  isUnknownArtistFolder,
  letterFolderForArtist,
} from './library-path-layout';
import {
  stripCataloguePath,
  type LibraryPathLayout,
} from './library-paths';
import { metadataMatchesFilenameFallback } from './fs-utils';

export interface LibraryPlacementInput {
  cataloguePath: string;
  title: string;
  artist: string | null;
  albumArtist: string | null;
  album: string | null;
  year: number | null;
  trackNo: number | null;
  format: string;
  layout: LibraryPathLayout;
  /** Absolute resolved main library root, or null when none configured. */
  mainRoot: string | null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fileExtension(cataloguePath: string, format: string): string {
  const base = cataloguePath.replace(/\\/g, '/').split('/').pop() ?? '';
  const fromPath = extname(base).toLowerCase();
  if (fromPath) {
    return fromPath;
  }
  const trimmed = format.trim().toLowerCase();
  return trimmed ? `.${trimmed.replace(/^\./, '')}` : '';
}

const CANONICAL_ALBUM_FOLDER = /^(?:\d{4} - .+|Singles)$/;
const CANONICAL_TRACK_FILE = /^(?:\d{1,3} - )?.+\.[^.]+$/;

/**
 * True when a path under the main library already follows
 * Letter/Artist/Year - Album/NN - Title (or the Unknown Artist / Singles forms).
 * Used when tags are incomplete, so a destination path cannot be built, but the
 * file is already filed in the library layout.
 */
export function pathHasCanonicalLayoutShape(relativeUnderMain: string): boolean {
  const parts = relativeUnderMain.replace(/\\/g, '/').split('/').filter(Boolean);
  let artist: string;
  let albumFolder: string;
  let file: string;
  if (parts.length === 3 && isUnknownArtistFolder(parts[0] ?? '')) {
    artist = parts[0]!;
    albumFolder = parts[1]!;
    file = parts[2]!;
  } else if (parts.length === 4) {
    const letter = parts[0]!;
    artist = parts[1]!;
    albumFolder = parts[2]!;
    file = parts[3]!;
    if (isUnknownArtistFolder(artist) || letterFolderForArtist(artist) !== letter) {
      return false;
    }
  } else {
    return false;
  }
  if (!CANONICAL_ALBUM_FOLDER.test(albumFolder) || !CANONICAL_TRACK_FILE.test(file)) {
    return false;
  }
  return artist.length > 0;
}

/** True when actual equals canonical, or canonical with a move conflict suffix `(N)`. */
export function matchesCanonicalLayoutPath(
  actual: string,
  canonical: string,
): boolean {
  const normalizedActual = actual.replace(/\\/g, '/');
  const normalizedCanonical = canonical.replace(/\\/g, '/');
  if (normalizedActual === normalizedCanonical) {
    return true;
  }

  const slash = normalizedCanonical.lastIndexOf('/');
  const dir = slash >= 0 ? normalizedCanonical.slice(0, slash) : '';
  const file =
    slash >= 0 ? normalizedCanonical.slice(slash + 1) : normalizedCanonical;
  const dot = file.lastIndexOf('.');
  if (dot <= 0) {
    return false;
  }
  const stem = file.slice(0, dot);
  const ext = file.slice(dot);

  const actualSlash = normalizedActual.lastIndexOf('/');
  const actualDir =
    actualSlash >= 0 ? normalizedActual.slice(0, actualSlash) : '';
  const actualFile =
    actualSlash >= 0
      ? normalizedActual.slice(actualSlash + 1)
      : normalizedActual;
  if (actualDir !== dir) {
    return false;
  }

  const match = actualFile.match(
    new RegExp(`^${escapeRegExp(stem)} \\((\\d+)\\)${escapeRegExp(ext)}$`),
  );
  if (!match) {
    return false;
  }
  return Number(match[1]) >= 2;
}

export function relativePathUnderMain(
  cataloguePath: string,
  layout: LibraryPathLayout,
  mainRoot: string,
): string | null {
  const normalized = cataloguePath.replace(/\\/g, '/');
  if (!layout.multiRoot) {
    return normalized;
  }
  const key = layout.keys.get(mainRoot);
  if (!key) {
    return null;
  }
  return stripCataloguePath(key, normalized);
}

/**
 * Classify a track relative to the main library root and canonical layout.
 * Non-main roots never count as organized, even when tidy there.
 */
export function classifyLibraryPlacement(
  input: LibraryPlacementInput,
): LibraryPlacement {
  if (!input.mainRoot) {
    return 'outside_main';
  }

  const underMain = relativePathUnderMain(
    input.cataloguePath,
    input.layout,
    input.mainRoot,
  );
  if (underMain == null) {
    return 'outside_main';
  }

  const expected = buildLibraryRelativePath({
    title: input.title,
    artist: input.artist,
    albumArtist: input.albumArtist,
    album: input.album,
    year: input.year,
    trackNo: input.trackNo,
    fileExtension: fileExtension(input.cataloguePath, input.format),
  });
  if (!expected) {
    // The catalogue still has the filename guess (year stuffed into the album
    // folder name). A file already in Letter/Artist/Year - Album/NN - Title
    // is in the library layout; the crosshair would only offer a broken move.
    if (
      pathHasCanonicalLayoutShape(underMain) &&
      metadataMatchesFilenameFallback(
        {
          title: input.title,
          artist: input.artist,
          album: input.album,
          albumArtist: input.albumArtist,
          trackNo: input.trackNo,
          year: input.year,
        },
        input.cataloguePath,
      )
    ) {
      return 'organized';
    }
    return 'in_main_unsorted';
  }
  if (matchesCanonicalLayoutPath(underMain, expected)) {
    return 'organized';
  }
  return 'in_main_unsorted';
}

/** Map settings main path string → absolute root from layout.roots. */
export function resolveMainRootAbsolute(
  configuredPaths: string[],
  effectiveMainPath: string | null,
  layout: LibraryPathLayout,
): string | null {
  if (layout.roots.length === 0) {
    return null;
  }
  const main =
    effectiveMainPath && configuredPaths.includes(effectiveMainPath)
      ? effectiveMainPath
      : (configuredPaths[0] ?? null);
  if (!main) {
    return null;
  }
  const index = configuredPaths.indexOf(main);
  if (index < 0) {
    return null;
  }
  return layout.roots[index] ?? null;
}
