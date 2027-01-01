import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NowPlayingService } from './now-playing.service';
import { createTestDb, insertTrack } from '../test/test-db';

describe('NowPlayingService', () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it('reads album.nfo review for an audio track', async () => {
    const { db, cleanup } = createTestDb();
    cleanups.push(cleanup);
    const root = mkdtempSync(join(tmpdir(), 'karaokej-album-'));
    cleanups.push(() => rmSync(root, { recursive: true, force: true }));
    const folder = join(root, 'ABBA', '1976 - Arrival');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, '01 - Dancing Queen.mp3'), 'fake-audio');
    writeFileSync(
      join(folder, 'album.nfo'),
      '<album><review>The album that made ABBA global.</review></album>',
    );

    const trackId = insertTrack(db, {
      relativePath: 'ABBA/1976 - Arrival/01 - Dancing Queen.mp3',
      title: 'Dancing Queen',
      artist: 'ABBA',
      album: 'Arrival',
      coverGroup: 'aabbccddeeff0011',
    });

    const service = new NowPlayingService(
      {
        getTrack: (id: number) =>
          db.raw.prepare(`SELECT * FROM tracks WHERE id = ?`).get(id),
      } as never,
      {
        ensureResolved: async () => ({ status: 'none', hash: null }),
      } as never,
      {
        ensureForTrack: async () => ({ status: 'none', hash: null, format: 'jpg' }),
      } as never,
      { resolveMovieFolder: () => null } as never,
      {
        resolveUnderLibrary: (relativePath: string) => join(root, relativePath),
      } as never,
    );

    await expect(service.getForTrack(trackId)).resolves.toMatchObject({
      trackId,
      artworkKind: 'none',
      plot: null,
      albumReview: 'The album that made ABBA global.',
    });
  });
});
