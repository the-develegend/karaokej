import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TrackDto, TrackLoopSettingsDto } from '@karaokej/shared';
import { DbService } from '../db/db.service';
import { trackToDto } from '../db/types';
import { loadCoverInfoForTrack } from '../covers/cover-lookup';
import { LibraryService } from '../library/library.service';
import { SessionService } from '../session/session.service';
import { managedTagsForTrack } from '../tags/tag-cache';

@Injectable()
export class LoopSettingsService {
  constructor(
    private readonly db: DbService,
    private readonly library: LibraryService,
    private readonly session: SessionService,
  ) {}

  setLoopSettings(
    trackId: number,
    body: Partial<TrackLoopSettingsDto>,
  ): TrackDto {
    const track = this.library.getTrack(trackId);
    if (!track) {
      throw new NotFoundException('Track not found');
    }
    if (track.media_kind === 'movie') {
      throw new BadRequestException(
        'Sample-accurate loop is only available for audio tracks',
      );
    }

    const sampleAccurateLoop =
      body.sampleAccurateLoop !== undefined
        ? Boolean(body.sampleAccurateLoop)
        : Boolean(track.sample_accurate_loop);

    let loopStartMs: number | null =
      body.loopStartMs !== undefined ? normalizeOptionalMs(body.loopStartMs) : (track.loop_start_ms ?? null);
    let loopEndMs: number | null =
      body.loopEndMs !== undefined ? normalizeOptionalMs(body.loopEndMs) : (track.loop_end_ms ?? null);

    if (!sampleAccurateLoop) {
      loopStartMs = null;
      loopEndMs = null;
    } else {
      validateLoopPoints(track.duration_ms, loopStartMs, loopEndMs);
    }

    this.db.raw
      .prepare(
        `UPDATE tracks
         SET sample_accurate_loop = ?, loop_start_ms = ?, loop_end_ms = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        sampleAccurateLoop ? 1 : 0,
        loopStartMs,
        loopEndMs,
        Date.now(),
        trackId,
      );
    this.session.broadcast();

    const updated = this.library.getTrack(trackId);
    if (!updated) {
      throw new NotFoundException('Track not found');
    }
    return trackToDto(
      updated,
      null,
      loadCoverInfoForTrack(this.db.raw, updated),
      managedTagsForTrack(this.db.raw, updated.id),
    );
  }
}

function normalizeOptionalMs(value: number | null): number | null {
  if (value == null) {
    return null;
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new BadRequestException('loop points must be non-negative milliseconds');
  }
  return Math.floor(value);
}

function validateLoopPoints(
  durationMs: number | null,
  loopStartMs: number | null,
  loopEndMs: number | null,
): void {
  if (loopStartMs == null && loopEndMs == null) {
    return;
  }
  const duration = durationMs ?? 0;
  if (duration <= 0) {
    throw new BadRequestException('Track duration is unknown; loop points cannot be set yet');
  }
  const start = loopStartMs ?? 0;
  const end = loopEndMs ?? duration;
  if (start >= end) {
    throw new BadRequestException('loop start must be before loop end');
  }
  if (start >= duration || end > duration) {
    throw new BadRequestException('loop points must be within the track duration');
  }
}