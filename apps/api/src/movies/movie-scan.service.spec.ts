import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MovieScanService } from './movie-scan.service';
import { createTestDb } from '../test/test-db';
import { trackToDto, type TrackRow } from '../db/types';

describe('MovieScanService plot', () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it('stores movie.nfo plot and exposes it on the track DTO', async () => {
    const { db, cleanup } = createTestDb();
    cleanups.push(cleanup);

    const root = mkdtempSync(join(tmpdir(), 'karaokej-movies-'));
    cleanups.push(() => rmSync(root, { recursive: true, force: true }));
    const folder = join(root, 'Whiplash (2014)');
    mkdirSync(folder);
    writeFileSync(join(folder, 'Whiplash.mp4'), 'fake-video');
    writeFileSync(
      join(folder, 'movie.nfo'),
      `<movie>
        <title>Whiplash</title>
        <year>2014</year>
        <plot>A drummer pursues perfection at any cost.</plot>
        <runtime>107</runtime>
      </movie>`,
    );

    const scan = new MovieScanService(
      db as never,
      {
        ffprobePath: 'ffprobe-missing-for-test',
        scanFsTimeoutMs: 1000,
      } as never,
      { getMovieLibraryPath: () => root } as never,
    );

    await scan.scan({
      cancelRequested: () => false,
      onProgress: () => undefined,
      walkErrors: [],
    });

    const row = db.raw
      .prepare(`SELECT * FROM tracks WHERE relative_path = ?`)
      .get('movie/Whiplash (2014)') as TrackRow;
    expect(row.plot).toBe('A drummer pursues perfection at any cost.');
    expect(trackToDto(row).plot).toBe('A drummer pursues perfection at any cost.');
  });
});
