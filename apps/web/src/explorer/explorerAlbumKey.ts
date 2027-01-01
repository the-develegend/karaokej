import { TrackDto } from '@karaokej/shared';

export const SINGLES_KEY_PREFIX = 'singles:';

function normalizeToken(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Matches album keys returned by GET /api/albums for locate and jump. */
export function explorerAlbumKey(track: TrackDto): string {
  if (!(track.album ?? '').trim()) {
    return `${SINGLES_KEY_PREFIX}${normalizeToken(track.artist)}`;
  }
  return (track.coverGroup ?? '').trim();
}