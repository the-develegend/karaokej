import { AlbumSort, TrackDto } from '@karaokej/shared';
import { coverGroupKey } from '../covers/cover-group-key';
import { TrackRow } from '../db/types';
import { normalizeToken } from './fs-utils';

export const SINGLES_KEY_PREFIX = 'singles:';

const VARIOUS_ARTISTS = 'Various artists';
const SINGLES_TITLE = 'Singles';

const MISSING_TRACK_NO = 999_999;

export function albumKeyForTrackRow(row: TrackRow): string {
  const album = (row.album ?? '').trim();
  if (!album) {
    return `${SINGLES_KEY_PREFIX}${normalizeToken(row.artist ?? '')}`;
  }
  const group = row.cover_group?.trim();
  if (group) {
    return group;
  }
  return coverGroupKey(row.relative_path, row.album);
}

export function trackOrderWithinAlbum(a: TrackRow, b: TrackRow): number {
  const trackNoA = a.track_no ?? MISSING_TRACK_NO;
  const trackNoB = b.track_no ?? MISSING_TRACK_NO;
  if (trackNoA !== trackNoB) {
    return trackNoA - trackNoB;
  }
  const titleCmp = (a.title ?? '').localeCompare(b.title ?? '', undefined, {
    sensitivity: 'accent',
  });
  if (titleCmp !== 0) {
    return titleCmp;
  }
  return a.id - b.id;
}

function distinctNormalized(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const norm = normalizeToken(value);
    if (!norm || seen.has(norm)) {
      continue;
    }
    seen.add(norm);
    out.push(value.trim());
  }
  return out;
}

export function displayArtistForAlbumRows(rows: TrackRow[]): string {
  const albumArtists = distinctNormalized(
    rows.map((row) => (row.album_artist ?? '').trim()).filter(Boolean),
  );
  if (albumArtists.length === 1) {
    return albumArtists[0]!;
  }
  const artists = distinctNormalized(
    rows.map((row) => (row.artist ?? '').trim()).filter(Boolean),
  );
  if (artists.length === 1) {
    return artists[0]!;
  }
  if (artists.length === 0) {
    return 'Unknown artist';
  }
  return VARIOUS_ARTISTS;
}

export function displayYearForAlbumRows(rows: TrackRow[]): number | null {
  const years = rows
    .map((row) => row.year)
    .filter((y): y is number => y != null && Number.isFinite(y));
  if (years.length === 0) {
    return null;
  }
  const distinct = new Set(years);
  if (distinct.size === 1) {
    return years[0]!;
  }
  return Math.min(...years);
}

export function displayTitleForAlbumKey(key: string, rows: TrackRow[]): string {
  if (key.startsWith(SINGLES_KEY_PREFIX)) {
    return SINGLES_TITLE;
  }
  const albums = distinctNormalized(
    rows.map((row) => (row.album ?? '').trim()).filter(Boolean),
  );
  if (albums.length === 1) {
    return albums[0]!;
  }
  if (albums.length > 1) {
    return albums.sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'accent' }),
    )[0]!;
  }
  return 'Unknown album';
}

export interface AlbumGroupDraft {
  key: string;
  rows: TrackRow[];
}

export function groupTrackRowsByAlbum(rows: TrackRow[]): AlbumGroupDraft[] {
  const byKey = new Map<string, TrackRow[]>();
  for (const row of rows) {
    const key = albumKeyForTrackRow(row);
    const list = byKey.get(key);
    if (list) {
      list.push(row);
    } else {
      byKey.set(key, [row]);
    }
  }
  return [...byKey.entries()].map(([key, groupRows]) => ({
    key,
    rows: [...groupRows].sort(trackOrderWithinAlbum),
  }));
}

export function sortAlbumGroups(
  groups: AlbumGroupDraft[],
  sort: AlbumSort,
): AlbumGroupDraft[] {
  const missingYear = 9_999_999;
  return [...groups].sort((a, b) => {
    const titleA = displayTitleForAlbumKey(a.key, a.rows);
    const titleB = displayTitleForAlbumKey(b.key, b.rows);
    const artistA = displayArtistForAlbumRows(a.rows);
    const artistB = displayArtistForAlbumRows(b.rows);
    const yearA = displayYearForAlbumRows(a.rows) ?? missingYear;
    const yearB = displayYearForAlbumRows(b.rows) ?? missingYear;

    let cmp = 0;
    switch (sort) {
      case 'artist':
        cmp =
          artistA.localeCompare(artistB, undefined, { sensitivity: 'accent' }) ||
          titleA.localeCompare(titleB, undefined, { sensitivity: 'accent' });
        break;
      case 'year':
        cmp =
          yearA - yearB ||
          titleA.localeCompare(titleB, undefined, { sensitivity: 'accent' });
        break;
      case 'album':
      default:
        cmp =
          titleA.localeCompare(titleB, undefined, { sensitivity: 'accent' }) ||
          artistA.localeCompare(artistB, undefined, { sensitivity: 'accent' });
        break;
    }
    if (cmp !== 0) {
      return cmp;
    }
    return a.key.localeCompare(b.key);
  });
}

export function pageForAlbumKey(
  sortedKeys: string[],
  key: string,
  limit: number,
): number | null {
  const index = sortedKeys.indexOf(key);
  if (index < 0) {
    return null;
  }
  const safeLimit = Math.max(1, limit);
  return Math.floor(index / safeLimit) + 1;
}

export function attachTracksToAlbumDraft(
  draft: AlbumGroupDraft,
  tracks: TrackDto[],
): {
  key: string;
  title: string;
  artist: string;
  year: number | null;
  trackCount: number;
  coverGroup: string | null;
  coverVersion: string | null;
  coverStatus: TrackDto['coverStatus'];
} {
  const rep = tracks[0];
  return {
    key: draft.key,
    title: displayTitleForAlbumKey(draft.key, draft.rows),
    artist: displayArtistForAlbumRows(draft.rows),
    year: displayYearForAlbumRows(draft.rows),
    trackCount: tracks.length,
    coverGroup: rep?.coverGroup ?? null,
    coverVersion: rep?.coverVersion ?? null,
    coverStatus: rep?.coverStatus ?? 'pending',
  };
}