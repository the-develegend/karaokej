import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { ScanIssueDto, VideoFormat } from '@karaokej/shared';
import { AppConfigService } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { isJunkDir } from '../library/fs-utils';
import { resolveReliableDurationMs } from '../library/probe-duration';
import { SettingsService } from '../settings/settings.service';
import {
  isRarPartName,
  isSkippedMovieDir,
  isVideoFileName,
  movieCataloguePath,
  pickMoviePosterName,
  selectMovieParts,
  videoFormatForName,
} from './movie-files';
import { resolveMovieLanguage } from './movie-language';
import { movieTitleFromFolder, parseMovieNfo } from './movie-nfo';

export interface MovieScanProgress {
  processed: number;
  total: number;
  message: string;
}

@Injectable()
export class MovieScanService {
  private readonly logger = new Logger(MovieScanService.name);

  constructor(
    private readonly db: DbService,
    private readonly config: AppConfigService,
    private readonly settings: SettingsService,
  ) {}

  movieRoot(): string | null {
    const configured = this.settings.getMovieLibraryPath();
    if (!configured) {
      return null;
    }
    return configured;
  }

  async scan(options: {
    cancelRequested: () => boolean;
    onProgress: (progress: MovieScanProgress) => void;
    walkErrors: ScanIssueDto[];
  }): Promise<{ processed: number; skipped: number }> {
    const root = this.movieRoot();
    if (!root || !existsSync(root)) {
      return { processed: 0, skipped: 0 };
    }

    let entries;
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch (err) {
      options.walkErrors.push({
        path: root,
        op: 'readdir',
        message: err instanceof Error ? err.message : String(err),
      });
      return { processed: 0, skipped: 0 };
    }

    const folders = entries
      .filter((entry) => entry.isDirectory() && !isJunkDir(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));

    const seen = new Set<string>();
    let processed = 0;
    let skipped = 0;
    const startedAt = Date.now();

    for (const folderName of folders) {
      if (options.cancelRequested()) {
        break;
      }
      const cataloguePath = movieCataloguePath(folderName);
      try {
        const indexed = await this.indexMovieFolder(root, folderName);
        if (indexed) {
          seen.add(cataloguePath);
          processed += 1;
        } else {
          skipped += 1;
        }
      } catch (err) {
        skipped += 1;
        options.walkErrors.push({
          path: join(root, folderName),
          op: 'parse',
          message: err instanceof Error ? err.message : String(err),
        });
      }
      const elapsed = Math.max(1, Date.now() - startedAt);
      const rate = processed / (elapsed / 1000);
      options.onProgress({
        processed,
        total: folders.length,
        message: `Scanning movies (${processed}/${folders.length}) · ${folderName}${
          rate > 0 ? ` · ~${rate.toFixed(1)}/s` : ''
        }`,
      });
    }

    if (!options.cancelRequested()) {
      const existing = this.db.raw
        .prepare(
          `SELECT id, relative_path FROM tracks WHERE media_kind = 'movie'`,
        )
        .all() as Array<{ id: number; relative_path: string }>;
      const stale = existing.filter((row) => !seen.has(row.relative_path));
      if (stale.length > 0) {
        const now = Date.now();
        const mark = this.db.raw.prepare(
          `UPDATE tracks SET available = 0, updated_at = ? WHERE id = ?`,
        );
        const deleteQueue = this.db.raw.prepare(
          `DELETE FROM queue_items WHERE track_id = ?`,
        );
        const tx = this.db.raw.transaction(() => {
          for (const row of stale) {
            mark.run(now, row.id);
            deleteQueue.run(row.id);
          }
        });
        tx();
      }
    }

    return { processed, skipped };
  }

  private async indexMovieFolder(
    root: string,
    folderName: string,
  ): Promise<boolean> {
    const folderPath = join(root, folderName);
    const listing = await readdir(folderPath, { withFileTypes: true });
    const fileNames = listing.filter((entry) => entry.isFile()).map((entry) => entry.name);
    const childDirs = listing
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);

    if (childDirs.some((name) => isSkippedMovieDir(name) && /video_ts|bdmv/i.test(name))) {
      const hasTopVideo = fileNames.some(isVideoFileName);
      if (!hasTopVideo) {
        return false;
      }
    }

    const videoCandidates: Array<{
      name: string;
      sizeBytes: number;
      mtimeMs: number;
    }> = [];
    for (const name of fileNames) {
      if (!isVideoFileName(name)) {
        continue;
      }
      const info = await stat(join(folderPath, name));
      videoCandidates.push({ name, sizeBytes: info.size, mtimeMs: Math.floor(info.mtimeMs) });
    }

    if (videoCandidates.length === 0) {
      const rarOnly = fileNames.some(isRarPartName);
      if (rarOnly || childDirs.some((name) => isSkippedMovieDir(name))) {
        return false;
      }
      return false;
    }

    const selected = selectMovieParts(videoCandidates);
    if (selected.length === 0) {
      return false;
    }

    const parts = selected.map((candidate, index) => {
      const full = videoCandidates.find((file) => file.name === candidate.name)!;
      return {
        partIndex: index,
        fileName: candidate.name,
        relativePath: `${folderName}/${candidate.name}`.replace(/\\/g, '/'),
        sizeBytes: full.sizeBytes,
        mtimeMs: full.mtimeMs,
        format: videoFormatForName(candidate.name) as VideoFormat,
      };
    });

    const cataloguePath = movieCataloguePath(folderName);
    const existing = this.db.raw
      .prepare(
        `SELECT id, size_bytes, mtime_ms FROM tracks WHERE relative_path = ?`,
      )
      .get(cataloguePath) as
      | { id: number; size_bytes: number; mtime_ms: number }
      | undefined;
    const existingParts = existing
      ? (this.db.raw
          .prepare(
            `SELECT part_index, relative_path, size_bytes, mtime_ms, duration_ms
             FROM movie_parts WHERE track_id = ? ORDER BY part_index`,
          )
          .all(existing.id) as Array<{
          part_index: number;
          relative_path: string;
          size_bytes: number;
          mtime_ms: number;
          duration_ms: number | null;
        }>)
      : [];

    const unchanged =
      existing != null &&
      existingParts.length === parts.length &&
      parts.every((part, index) => {
        const prev = existingParts[index];
        return (
          prev != null &&
          prev.relative_path === part.relativePath &&
          prev.size_bytes === part.sizeBytes &&
          prev.mtime_ms === part.mtimeMs
        );
      });

    const nfo = await this.readNfo(folderPath);
    const title = nfo.title?.trim() || movieTitleFromFolder(folderName);
    const year = nfo.year;
    const genres = nfo.genres;
    const language = resolveMovieLanguage({
      nfoLanguage: nfo.language,
      folderName,
    });
    const rating = nfo.rating;
    const posterName = pickMoviePosterName(fileNames);
    const coverGroup = createHash('sha1')
      .update(`movie\u001f${folderName}`)
      .digest('hex')
      .slice(0, 16);
    const now = Date.now();
    const totalSize = parts.reduce((sum, part) => sum + part.sizeBytes, 0);
    const latestMtime = Math.max(...parts.map((part) => part.mtimeMs));
    const primaryFormat = parts[0]!.format;

    let durationMs: number | null = null;
    if (unchanged && existingParts.every((part) => part.duration_ms != null)) {
      durationMs = existingParts.reduce(
        (sum, part) => sum + (part.duration_ms ?? 0),
        0,
      );
    } else {
      const probed: Array<number | null> = [];
      for (const part of parts) {
        const absolute = join(root, part.relativePath);
        const ms = await resolveReliableDurationMs(absolute, {
          ffprobePath: this.config.ffprobePath,
          fsTimeoutMs: this.config.scanFsTimeoutMs,
          relativePath: part.relativePath,
        });
        probed.push(ms);
      }
      if (probed.every((value) => value != null)) {
        durationMs = probed.reduce((sum, value) => sum + (value ?? 0), 0);
      } else if (nfo.runtimeMinutes) {
        durationMs = Math.round(nfo.runtimeMinutes * 60_000);
      }
      parts.forEach((part, index) => {
        (part as { durationMs?: number | null }).durationMs = probed[index] ?? null;
      });
    }

    const tx = this.db.raw.transaction(() => {
      this.db.raw
        .prepare(
          `INSERT INTO tracks (
             relative_path, format, size_bytes, mtime_ms, title, artist, album,
             album_artist, track_no, duration_ms, lyric_status, rating, year, genres,
             metadata_status, cover_group, available, media_kind, language, plot, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, 'missing', ?, ?, ?, 'ready', ?, 1, 'movie', ?, ?, ?, ?)
           ON CONFLICT(relative_path) DO UPDATE SET
             format = excluded.format,
             size_bytes = excluded.size_bytes,
             mtime_ms = excluded.mtime_ms,
             title = excluded.title,
             duration_ms = excluded.duration_ms,
             rating = excluded.rating,
             year = excluded.year,
             genres = excluded.genres,
             language = excluded.language,
             plot = excluded.plot,
             metadata_status = 'ready',
             cover_group = excluded.cover_group,
             available = 1,
             media_kind = 'movie',
             updated_at = excluded.updated_at`,
        )
        .run(
          cataloguePath,
          primaryFormat,
          totalSize,
          latestMtime,
          title,
          durationMs,
          rating,
          year,
          JSON.stringify(genres),
          coverGroup,
          language,
          nfo.plot,
          now,
          now,
        );
      const row = this.db.raw
        .prepare(`SELECT id FROM tracks WHERE relative_path = ?`)
        .get(cataloguePath) as { id: number };
      this.db.raw.prepare(`DELETE FROM movie_parts WHERE track_id = ?`).run(row.id);
      const insertPart = this.db.raw.prepare(
        `INSERT INTO movie_parts (
           track_id, part_index, relative_path, size_bytes, mtime_ms, duration_ms
         ) VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const part of parts) {
        const duration =
          unchanged
            ? existingParts[part.partIndex]?.duration_ms ?? null
            : ((part as { durationMs?: number | null }).durationMs ?? null);
        insertPart.run(
          row.id,
          part.partIndex,
          part.relativePath,
          part.sizeBytes,
          part.mtimeMs,
          duration,
        );
      }
      this.db.raw
        .prepare(
          `INSERT OR IGNORE INTO cover_groups (group_key, status) VALUES (?, 'pending')`,
        )
        .run(coverGroup);
      if (!posterName) {
        this.db.raw
          .prepare(
            `UPDATE cover_groups SET status = 'none', checked_at = ? WHERE group_key = ? AND status = 'pending'`,
          )
          .run(now, coverGroup);
      }
    });
    tx();
    return true;
  }

  private async readNfo(folderPath: string) {
    const nfoPath = join(folderPath, 'movie.nfo');
    try {
      const xml = await readFile(nfoPath, 'utf8');
      return parseMovieNfo(xml);
    } catch {
      return parseMovieNfo('');
    }
  }
}
