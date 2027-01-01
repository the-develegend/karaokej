import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaybackService } from './playback.service';
import { QueueService } from '../queue/queue.service';
import { createMockSession } from '../test/mock-session';
import { createTestDb, insertTrack, TestDbService } from '../test/test-db';

function setLoop(db: TestDbService, enabled: boolean): void {
  db.raw
    .prepare(`UPDATE playback_state SET loop_queue = ? WHERE id = 1`)
    .run(enabled ? 1 : 0);
}

function setCurrent(db: TestDbService, queueItemId: number | null, status = 'playing'): void {
  db.raw
    .prepare(
      `UPDATE playback_state SET current_queue_item_id = ?, status = ?, position_ms = 0 WHERE id = 1`,
    )
    .run(queueItemId, status);
}

describe('PlaybackService loop', () => {
  let db: TestDbService;
  let cleanup: () => void;
  let playback: PlaybackService;
  let queue: QueueService;
  let trackA: number;
  let trackB: number;

  beforeEach(() => {
    ({ db, cleanup } = createTestDb());
    const session = createMockSession(db);
    const settings = {
      isRemovePlayedFromQueueEnabled: vi.fn(() => false),
      patch: vi.fn(),
    };
    const separation = { ensureScheduledForCurrentQueue: vi.fn() };
    playback = new PlaybackService(
      db as never,
      session,
      {} as QueueService,
      settings as never,
      separation as never,
    );
    queue = new QueueService(db as never, session, playback as never);
    Object.assign(playback, { queue });
    trackA = insertTrack(db, {
      relativePath: 'a/song-a.mp3',
      title: 'Song A',
      artist: 'Artist A',
    });
    trackB = insertTrack(db, {
      relativePath: 'b/song-b.mp3',
      title: 'Song B',
      artist: 'Artist B',
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('restarts the only queue item when loop is on and skip reaches the end', () => {
    queue.add(trackA);
    const items = queue.list();
    setCurrent(db, items[0]!.id);
    setLoop(db, true);

    playback.skip();

    const state = playback.get();
    expect(state.currentQueueItemId).toBe(items[0]!.id);
    expect(state.status).toBe('playing');
    expect(state.seekSeq).toBeGreaterThan(0);
  });

  it('replays the first item in the same order when loop is on and skip leaves the last item', () => {
    const trackC = insertTrack(db, {
      relativePath: 'c/song-c.mp3',
      title: 'Song C',
      artist: 'Artist C',
    });
    queue.add(trackA);
    queue.add(trackB);
    queue.add(trackC);
    const items = queue.list();
    const order = items.map((item) => item.id);
    setCurrent(db, items[2]!.id);
    setLoop(db, true);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);

    playback.skip();

    random.mockRestore();
    const state = playback.get();
    expect(queue.list().map((item) => item.id)).toEqual(order);
    expect(state.currentQueueItemId).toBe(items[0]!.id);
    expect(state.status).toBe('playing');
  });

  it('persists loop toggle on playback state', () => {
    playback.setLoopQueue(true);
    expect(playback.get().loopQueue).toBe(true);
    playback.setLoopQueue(false);
    expect(playback.get().loopQueue).toBe(false);
  });

  it('restarts the current track when previous is pressed after three seconds', () => {
    queue.add(trackA);
    queue.add(trackB);
    const items = queue.list();
    setCurrent(db, items[1]!.id);
    db.raw
      .prepare(`UPDATE playback_state SET position_ms = ? WHERE id = 1`)
      .run(4_000);

    playback.previous();

    const state = playback.get();
    expect(state.currentQueueItemId).toBe(items[1]!.id);
    expect(state.positionMs).toBe(0);
    expect(state.seekSeq).toBeGreaterThan(0);
  });

  it('moves to the previous queue item when previous is pressed near the start', () => {
    queue.add(trackA);
    queue.add(trackB);
    const items = queue.list();
    setCurrent(db, items[1]!.id);

    playback.previous();

    const state = playback.get();
    expect(state.currentQueueItemId).toBe(items[0]!.id);
    expect(state.status).toBe('playing');
  });

  it('wraps to the last queue item when loop is on and previous leaves the first item', () => {
    queue.add(trackA);
    queue.add(trackB);
    const items = queue.list();
    setCurrent(db, items[0]!.id);
    setLoop(db, true);

    playback.previous();

    const state = playback.get();
    expect(state.currentQueueItemId).toBe(items[1]!.id);
    expect(state.status).toBe('playing');
  });

  it('persists loop track toggle on playback state', () => {
    playback.setLoopTrack(true);
    expect(playback.get().loopTrack).toBe(true);
    playback.setLoopTrack(false);
    expect(playback.get().loopTrack).toBe(false);
  });

  it('turns crossfade off when loop track is enabled', () => {
    const settings = {
      isRemovePlayedFromQueueEnabled: vi.fn(() => false),
      patch: vi.fn(),
    };
    const looping = new PlaybackService(
      db as never,
      createMockSession(db),
      queue,
      settings as never,
      { ensureScheduledForCurrentQueue: vi.fn() } as never,
    );

    looping.setLoopTrack(true);

    expect(settings.patch).toHaveBeenCalledWith({ crossfadeSeconds: 0 });
  });

  it('restarts the current track when it ends and loop track is on', () => {
    queue.add(trackA);
    queue.add(trackB);
    const items = queue.list();
    setCurrent(db, items[0]!.id);
    db.raw
      .prepare(`UPDATE playback_state SET loop_track = 1, position_ms = ? WHERE id = 1`)
      .run(12_000);

    playback.ended();

    const state = playback.get();
    expect(state.currentQueueItemId).toBe(items[0]!.id);
    expect(state.positionMs).toBe(0);
    expect(state.status).toBe('playing');
    expect(state.seekSeq).toBeGreaterThan(0);
  });

  it('still skips to the next track when loop track is on', () => {
    queue.add(trackA);
    queue.add(trackB);
    const items = queue.list();
    setCurrent(db, items[0]!.id);
    db.raw.prepare(`UPDATE playback_state SET loop_track = 1 WHERE id = 1`).run();

    playback.skip();

    const state = playback.get();
    expect(state.currentQueueItemId).toBe(items[1]!.id);
    expect(state.status).toBe('playing');
  });
});
