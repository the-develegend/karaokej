import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { LoopSettingsService } from './loop-settings.service';
import { createMockSession } from '../test/mock-session';
import {
  createMockLibraryConfig,
  createMockLibrarySettings,
  createMockMovieScan,
} from '../test/mock-library-deps';
import { createMockSeparation } from '../test/mock-separation';
import { createTestDb, insertTrack } from '../test/test-db';
import { LibraryService } from '../library/library.service';

function createTestLibrary(db: ReturnType<typeof createTestDb>['db']) {
  const session = createMockSession(db);
  const library = new LibraryService(
    db as never,
    createMockLibraryConfig() as never,
    session,
    createMockSeparation(),
    createMockLibrarySettings() as never,
    createMockMovieScan() as never,
  );
  return { session, library };
}

describe('LoopSettingsService', () => {
  it('persists sample-accurate loop flag on audio tracks', () => {
    const { db, cleanup } = createTestDb();
    const { session, library } = createTestLibrary(db);
    const service = new LoopSettingsService(db as never, library, session);
    const trackId = insertTrack(db, {
      relativePath: 'loops/beat.mp3',
      title: 'Beat',
      durationMs: 5_000,
    });

    const updated = service.setLoopSettings(trackId, { sampleAccurateLoop: true });

    expect(updated.sampleAccurateLoop).toBe(true);
    expect(updated.loopStartMs).toBeNull();
    expect(updated.loopEndMs).toBeNull();
    // List queries name their columns, so check the flag survives those too.
    expect(library.getTrackDto(trackId)?.sampleAccurateLoop).toBe(true);
    const found = library.search('Beat', 1, 15);
    expect(found.items[0]?.sampleAccurateLoop).toBe(true);
    cleanup();
  });

  it('rejects loop points outside duration', () => {
    const { db, cleanup } = createTestDb();
    const { session, library } = createTestLibrary(db);
    const service = new LoopSettingsService(db as never, library, session);
    const trackId = insertTrack(db, {
      relativePath: 'loops/short.mp3',
      title: 'Short',
      durationMs: 5_000,
    });

    expect(() =>
      service.setLoopSettings(trackId, {
        sampleAccurateLoop: true,
        loopStartMs: 4_000,
        loopEndMs: 6_000,
      }),
    ).toThrow(BadRequestException);
    cleanup();
  });

  it('rejects movies', () => {
    const { db, cleanup } = createTestDb();
    const { session, library } = createTestLibrary(db);
    const service = new LoopSettingsService(db as never, library, session);
    const trackId = insertTrack(db, {
      relativePath: 'movies/foo.mp4',
      title: 'Movie',
      mediaKind: 'movie',
    });

    expect(() =>
      service.setLoopSettings(trackId, { sampleAccurateLoop: true }),
    ).toThrow(BadRequestException);
    cleanup();
  });
});