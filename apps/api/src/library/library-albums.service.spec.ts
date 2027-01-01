import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { coverGroupKey } from '../covers/cover-group-key';
import { LibraryService } from './library.service';
import { createMockSession } from '../test/mock-session';
import { createMockSeparation } from '../test/mock-separation';
import {
  createMockLibraryConfig,
  createMockLibrarySettings,
  createMockMovieScan,
} from '../test/mock-library-deps';
import { createTestDb, insertTrack, TestDbService } from '../test/test-db';
import { albumKeyForTrackRow } from './library-albums';

describe('LibraryService.searchAlbums', () => {
  let db: TestDbService;
  let cleanup: () => void;
  let library: LibraryService;

  beforeEach(() => {
    ({ db, cleanup } = createTestDb());
    library = new LibraryService(
      db as never,
      createMockLibraryConfig() as never,
      createMockSession(db),
      createMockSeparation(),
      createMockLibrarySettings() as never,
      createMockMovieScan() as never,
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('returns one album with ordered tracks', () => {
    const group = coverGroupKey('Rock/Pump/a.mp3', 'Pump');
    insertTrack(db, {
      relativePath: 'Rock/Pump/a.mp3',
      title: 'Second',
      artist: 'Band',
      album: 'Pump',
      trackNo: 2,
      coverGroup: group,
    });
    insertTrack(db, {
      relativePath: 'Rock/Pump/b.mp3',
      title: 'First',
      artist: 'Band',
      album: 'Pump',
      trackNo: 1,
      coverGroup: group,
    });

    const page = library.searchAlbums('', 1, 15);
    expect(page.total).toBe(1);
    expect(page.items[0]!.title).toBe('Pump');
    expect(page.items[0]!.tracks.map((t) => t.title)).toEqual(['First', 'Second']);
  });

  it('hides albums with no matching search hits', () => {
    const group = coverGroupKey('a.mp3', 'Visible');
    insertTrack(db, {
      relativePath: 'a.mp3',
      title: 'Hit',
      artist: 'A',
      album: 'Visible',
      coverGroup: group,
    });
    insertTrack(db, {
      relativePath: 'b.mp3',
      title: 'Other',
      artist: 'B',
      album: 'Hidden',
      coverGroup: coverGroupKey('b.mp3', 'Hidden'),
    });

    const page = library.searchAlbums('Visible', 1, 15);
    expect(page.total).toBe(1);
    expect(page.items[0]!.title).toBe('Visible');
  });

  it('locates album page', () => {
    insertTrack(db, {
      relativePath: 'a.mp3',
      title: 'A',
      artist: 'X',
      album: 'Alpha',
      coverGroup: coverGroupKey('a.mp3', 'Alpha'),
    });
    insertTrack(db, {
      relativePath: 'b.mp3',
      title: 'B',
      artist: 'X',
      album: 'Beta',
      coverGroup: coverGroupKey('b.mp3', 'Beta'),
    });

    const betaKey = coverGroupKey('b.mp3', 'Beta');
    const located = library.locateAlbum(betaKey, '', 1);
    expect(located?.page).toBe(2);
  });

  it('groups singles per artist', () => {
    const id1 = insertTrack(db, {
      relativePath: 'a.mp3',
      title: 'One',
      artist: 'Solo',
      album: null,
    });
    const row = db.raw.prepare('SELECT * FROM tracks WHERE id = ?').get(id1);
    const key = albumKeyForTrackRow(row as never);

    const page = library.searchAlbums('', 1, 15);
    const singles = page.items.find((item) => item.key === key);
    expect(singles?.title).toBe('Singles');
    expect(singles?.artist).toBe('Solo');
  });
});