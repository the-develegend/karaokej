import { describe, it, expect } from 'vitest';
import { coverGroupKey } from '../covers/cover-group-key';
import {
  albumKeyForTrackRow,
  displayArtistForAlbumRows,
  displayTitleForAlbumKey,
  groupTrackRowsByAlbum,
  pageForAlbumKey,
  sortAlbumGroups,
  SINGLES_KEY_PREFIX,
} from './library-albums';
import type { TrackRow } from '../db/types';

function row(partial: Partial<TrackRow> & Pick<TrackRow, 'id' | 'relative_path' | 'title'>): TrackRow {
  return {
    format: 'mp3',
    size_bytes: 0,
    mtime_ms: 0,
    artist: null,
    album: null,
    album_artist: null,
    track_no: null,
    duration_ms: null,
    lyric_status: 'missing',
    lyric_source: null,
    lyric_checked_at: null,
    lrclib_id: null,
    fingerprint: null,
    rating: null,
    year: null,
    genres: null,
    metadata_status: 'ready',
    cover_group: null,
    musicbrainz_artist_id: null,
    available: 1,
    created_at: 0,
    updated_at: 0,
    ...partial,
  };
}

describe('library-albums', () => {
  it('groups tracks by cover group', () => {
    const group = coverGroupKey('Rock/Pump/song.mp3', 'Pump');
    const r1 = row({
      id: 1,
      relative_path: 'Rock/Pump/a.mp3',
      title: 'A',
      album: 'Pump',
      artist: 'Artist',
      cover_group: group,
      track_no: 1,
    });
    const r2 = row({
      id: 2,
      relative_path: 'Rock/Pump/b.mp3',
      title: 'B',
      album: 'Pump (Disc 2)',
      artist: 'Artist',
      cover_group: group,
      track_no: 1,
    });
    const groups = groupTrackRowsByAlbum([r1, r2]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.key).toBe(group);
  });

  it('groups untitled tracks as singles per artist', () => {
    const r1 = row({
      id: 1,
      relative_path: 'a.mp3',
      title: 'One',
      artist: 'Alice',
      album: null,
    });
    const r2 = row({
      id: 2,
      relative_path: 'b.mp3',
      title: 'Two',
      artist: 'Bob',
      album: null,
    });
    const groups = groupTrackRowsByAlbum([r1, r2]);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.key.startsWith(SINGLES_KEY_PREFIX)).toBe(true);
    expect(displayTitleForAlbumKey(groups[0]!.key, groups[0]!.rows)).toBe('Singles');
  });

  it('labels compilations as Various artists', () => {
    const group = coverGroupKey('Comp/song.mp3', 'Hits');
    const rows = [
      row({
        id: 1,
        relative_path: 'Comp/a.mp3',
        title: 'A',
        album: 'Hits',
        artist: 'Alice',
        cover_group: group,
      }),
      row({
        id: 2,
        relative_path: 'Comp/b.mp3',
        title: 'B',
        album: 'Hits',
        artist: 'Bob',
        cover_group: group,
      }),
    ];
    expect(displayArtistForAlbumRows(rows)).toBe('Various artists');
  });

  it('prefers album artist when set', () => {
    const group = coverGroupKey('Comp/song.mp3', 'Hits');
    const rows = [
      row({
        id: 1,
        relative_path: 'Comp/a.mp3',
        title: 'A',
        album: 'Hits',
        artist: 'Alice',
        album_artist: 'Various',
        cover_group: group,
      }),
      row({
        id: 2,
        relative_path: 'Comp/b.mp3',
        title: 'B',
        album: 'Hits',
        artist: 'Bob',
        album_artist: 'Various',
        cover_group: group,
      }),
    ];
    expect(displayArtistForAlbumRows(rows)).toBe('Various');
  });

  it('sorts albums by title and locates page', () => {
    const gA = coverGroupKey('a.mp3', 'Alpha');
    const gB = coverGroupKey('b.mp3', 'Beta');
    const groups = sortAlbumGroups(
      [
        { key: gB, rows: [row({ id: 2, relative_path: 'b.mp3', title: 't', album: 'Beta', cover_group: gB })] },
        { key: gA, rows: [row({ id: 1, relative_path: 'a.mp3', title: 't', album: 'Alpha', cover_group: gA })] },
      ],
      'album',
    );
    const keys = groups.map((g) => g.key);
    expect(pageForAlbumKey(keys, gA, 1)).toBe(1);
    expect(pageForAlbumKey(keys, gB, 1)).toBe(2);
  });

  it('uses cover_group or computes key for titled albums', () => {
    const stored = 'abc123';
    expect(
      albumKeyForTrackRow(
        row({
          id: 1,
          relative_path: 'x.mp3',
          title: 'T',
          album: 'Al',
          cover_group: stored,
        }),
      ),
    ).toBe(stored);
  });
});