import { Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import { PlaybackStateDto } from '@karaokej/shared';
import { DbService } from '../db/db.service';
import { SeparationService } from '../karaoke/separation.service';
import { QueueService } from '../queue/queue.service';
import { SessionService } from '../session/session.service';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class PlaybackService {
  constructor(
    private readonly db: DbService,
    @Inject(forwardRef(() => SessionService))
    private readonly session: SessionService,
    @Inject(forwardRef(() => QueueService))
    private readonly queue: QueueService,
    private readonly settings: SettingsService,
    @Inject(forwardRef(() => SeparationService))
    private readonly separation: SeparationService,
  ) {}

  get(): PlaybackStateDto {
    return this.session.getPlayback();
  }

  play(): PlaybackStateDto {
    const state = this.ensureCurrent();
    this.db.raw
      .prepare(
        `UPDATE playback_state SET status = 'playing', updated_at = ? WHERE id = 1`,
      )
      .run(Date.now());
    this.session.broadcast();
    return this.get();
  }

  pause(): PlaybackStateDto {
    this.db.raw
      .prepare(
        `UPDATE playback_state SET status = 'paused', updated_at = ? WHERE id = 1`,
      )
      .run(Date.now());
    this.session.broadcast();
    return this.get();
  }

  seek(positionMs: number): PlaybackStateDto {
    const clamped = Math.max(0, Math.floor(positionMs));
    this.db.raw
      .prepare(
        `UPDATE playback_state SET position_ms = ?, seek_seq = seek_seq + 1, updated_at = ? WHERE id = 1`,
      )
      .run(clamped, Date.now());
    this.session.broadcast();
    return this.get();
  }

  volume(volume: number): PlaybackStateDto {
    const clamped = Math.min(1, Math.max(0, volume));
    this.db.raw
      .prepare(
        `UPDATE playback_state SET volume = ?, updated_at = ? WHERE id = 1`,
      )
      .run(clamped, Date.now());
    this.session.broadcast();
    return this.get();
  }

  checkpoint(positionMs: number, clientId?: string): PlaybackStateDto {
    const playback = this.db.raw
      .prepare(`SELECT player_client_id, status FROM playback_state WHERE id = 1`)
      .get() as { player_client_id: string | null; status: string };
    if (clientId && playback.player_client_id && playback.player_client_id !== clientId) {
      return this.get();
    }
    this.db.raw
      .prepare(
        `UPDATE playback_state SET position_ms = ?, updated_at = ? WHERE id = 1`,
      )
      .run(Math.max(0, Math.floor(positionMs)), Date.now());
    return this.get();
  }

  skip(): PlaybackStateDto {
    const row = this.db.raw
      .prepare(`SELECT current_queue_item_id FROM playback_state WHERE id = 1`)
      .get() as { current_queue_item_id: number | null };
    if (!row.current_queue_item_id) {
      this.ensureCurrent();
      this.session.broadcast();
      return this.get();
    }
    const next = this.queue.nextItemAfter(row.current_queue_item_id);
    if (next) {
      this.setCurrent(next.id, 'playing');
    } else if (this.isLoopQueueEnabled()) {
      this.wrapQueueAndPlayFirst();
    } else {
      this.setCurrent(null, 'idle');
    }
    this.session.broadcast();
    return this.get();
  }

  /**
   * Go to the previous queue item, or restart the current track when more than
   * three seconds in (same pattern as most desktop media players).
   */
  previous(): PlaybackStateDto {
    const row = this.db.raw
      .prepare(
        `SELECT current_queue_item_id, position_ms FROM playback_state WHERE id = 1`,
      )
      .get() as { current_queue_item_id: number | null; position_ms: number };
    if (!row.current_queue_item_id) {
      this.ensureCurrent();
      this.session.broadcast();
      return this.get();
    }
    if (row.position_ms > 3_000) {
      return this.seek(0);
    }
    const prev = this.queue.previousItemBefore(row.current_queue_item_id);
    if (prev) {
      this.setCurrent(prev.id, 'playing');
    } else if (this.isLoopQueueEnabled()) {
      const last = this.queue.lastQueueItemId();
      if (last == null) {
        return this.seek(0);
      }
      this.setCurrent(last, 'playing');
    } else {
      return this.seek(0);
    }
    this.session.broadcast();
    return this.get();
  }

  ended(clientId?: string): PlaybackStateDto {
    const playback = this.db.raw
      .prepare(`SELECT player_client_id FROM playback_state WHERE id = 1`)
      .get() as { player_client_id: string | null };
    if (clientId && playback.player_client_id && playback.player_client_id !== clientId) {
      return this.get();
    }
    const row = this.db.raw
      .prepare(`SELECT current_queue_item_id FROM playback_state WHERE id = 1`)
      .get() as { current_queue_item_id: number | null };
    if (row.current_queue_item_id && this.isLoopTrackEnabled()) {
      this.restartCurrent();
      this.session.broadcast();
      return this.get();
    }
    if (
      this.settings.isRemovePlayedFromQueueEnabled() &&
      row.current_queue_item_id
    ) {
      this.queue.remove(row.current_queue_item_id);
      return this.get();
    }
    if (row.current_queue_item_id && this.advanceMoviePart(row.current_queue_item_id)) {
      this.session.broadcast();
      return this.get();
    }
    return this.skip();
  }

  private advanceMoviePart(queueItemId: number): boolean {
    const joined = this.db.raw
      .prepare(
        `SELECT t.id AS track_id, t.media_kind, p.part_index
         FROM queue_items q
         JOIN tracks t ON t.id = q.track_id
         JOIN playback_state p ON p.id = 1
         WHERE q.id = ?`,
      )
      .get(queueItemId) as
      | { track_id: number; media_kind: string | null; part_index: number }
      | undefined;
    if (!joined || joined.media_kind !== 'movie') {
      return false;
    }
    const count = this.db.raw
      .prepare(`SELECT COUNT(*) AS n FROM movie_parts WHERE track_id = ?`)
      .get(joined.track_id) as { n: number };
    const nextPart = (joined.part_index ?? 0) + 1;
    if (nextPart >= count.n) {
      return false;
    }
    this.db.raw
      .prepare(
        `UPDATE playback_state
         SET part_index = ?, position_ms = 0, seek_seq = seek_seq + 1, status = 'playing', updated_at = ?
         WHERE id = 1`,
      )
      .run(nextPart, Date.now());
    return true;
  }

  playQueueItem(queueItemId: number): PlaybackStateDto {
    const item = this.db.raw
      .prepare(`SELECT id FROM queue_items WHERE id = ?`)
      .get(queueItemId) as { id: number } | undefined;
    if (!item) {
      throw new NotFoundException('Queue item not found');
    }
    this.setCurrent(item.id, 'playing');
    this.session.broadcast();
    return this.get();
  }

  claimPlayer(clientId: string): PlaybackStateDto {
    this.session.claimPlayer(clientId);
    return this.get();
  }

  setLoopQueue(enabled: boolean): PlaybackStateDto {
    this.db.raw
      .prepare(
        `UPDATE playback_state SET loop_queue = ?, updated_at = ? WHERE id = 1`,
      )
      .run(enabled ? 1 : 0, Date.now());
    this.session.broadcast();
    return this.get();
  }

  isLoopQueueEnabled(): boolean {
    const row = this.db.raw
      .prepare(`SELECT loop_queue FROM playback_state WHERE id = 1`)
      .get() as { loop_queue: number };
    return Boolean(row.loop_queue);
  }

  setLoopTrack(enabled: boolean): PlaybackStateDto {
    this.db.raw
      .prepare(
        `UPDATE playback_state SET loop_track = ?, updated_at = ? WHERE id = 1`,
      )
      .run(enabled ? 1 : 0, Date.now());
    if (enabled) {
      this.settings.patch({ crossfadeSeconds: 0 });
    }
    this.session.broadcast();
    return this.get();
  }

  isLoopTrackEnabled(): boolean {
    const row = this.db.raw
      .prepare(`SELECT loop_track FROM playback_state WHERE id = 1`)
      .get() as { loop_track: number };
    return Boolean(row.loop_track);
  }

  tryLoopWrapAfterLastItem(): void {
    if (!this.isLoopQueueEnabled()) {
      return;
    }
    this.wrapQueueAndPlayFirst();
  }

  private wrapQueueAndPlayFirst(): void {
    const first = this.queue.firstQueueItemId();
    if (first == null) {
      this.setCurrent(null, 'idle');
      return;
    }
    this.setCurrent(first, 'playing');
  }

  private restartCurrent(): void {
    this.db.raw
      .prepare(
        `UPDATE playback_state
         SET position_ms = 0, part_index = 0, seek_seq = seek_seq + 1, status = 'playing', updated_at = ?
         WHERE id = 1`,
      )
      .run(Date.now());
  }

  private ensureCurrent(): PlaybackStateDto {
    const row = this.db.raw
      .prepare(`SELECT current_queue_item_id FROM playback_state WHERE id = 1`)
      .get() as { current_queue_item_id: number | null };
    if (row.current_queue_item_id) {
      const stillThere = this.db.raw
        .prepare(`SELECT id FROM queue_items WHERE id = ?`)
        .get(row.current_queue_item_id);
      if (stillThere) {
        return this.get();
      }
    }
    const first = this.db.raw
      .prepare(`SELECT id FROM queue_items ORDER BY position ASC, id ASC LIMIT 1`)
      .get() as { id: number } | undefined;
    this.setCurrent(first?.id ?? null, first ? 'paused' : 'idle');
    return this.get();
  }

  private setCurrent(
    queueItemId: number | null,
    status: 'idle' | 'playing' | 'paused',
  ): void {
    this.db.raw
      .prepare(
        `UPDATE playback_state
         SET current_queue_item_id = ?, status = ?, position_ms = 0, part_index = 0, seek_seq = seek_seq + 1, updated_at = ?
         WHERE id = 1`,
      )
      .run(queueItemId, status, Date.now());
    this.separation.ensureScheduledForCurrentQueue();
  }
}
