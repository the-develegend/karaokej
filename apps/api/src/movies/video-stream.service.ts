import { Injectable, NotFoundException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Request, Response } from 'express';
import type { MoviePlaybackInfoDto, VideoFormat } from '@karaokej/shared';
import { AppConfigService } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { MoviePartRow, TrackRow } from '../db/types';
import { spawnCollect } from '../external/ytdlp-cli';
import { LibraryService } from '../library/library.service';
import { StreamService } from '../stream/stream.service';
import { SettingsService } from '../settings/settings.service';
import { movieFolderFromCataloguePath, videoFormatForName } from './movie-files';
import {
  decideVideoPlaybackMode,
  mimeForPlaybackMode,
  parseFfprobeJson,
  type VideoProbe,
} from './video-playback';

@Injectable()
export class VideoStreamService {
  private readonly probeCache = new Map<string, VideoProbe>();

  constructor(
    private readonly db: DbService,
    private readonly library: LibraryService,
    private readonly stream: StreamService,
    private readonly config: AppConfigService,
    private readonly settings: SettingsService,
  ) {}

  async playbackInfo(trackId: number, partIndex = 0): Promise<MoviePlaybackInfoDto> {
    const { track, part, absolute, format } = this.resolvePart(trackId, partIndex);
    const probe = await this.probe(absolute);
    const mode = decideVideoPlaybackMode(format, probe);
    return {
      trackId: track.id,
      partIndex: part.part_index,
      partCount: this.partCount(track.id),
      mode,
      mime: mimeForPlaybackMode(mode, format),
      durationMs: part.duration_ms ?? track.duration_ms,
    };
  }

  async streamMovie(
    trackId: number,
    partIndex: number,
    startMs: number,
    req: Request,
    res: Response,
  ): Promise<void> {
    const { part, absolute, format } = this.resolvePart(trackId, partIndex);
    const probe = await this.probe(absolute);
    const mode = decideVideoPlaybackMode(format, probe);
    const mime = mimeForPlaybackMode(mode, format);

    if (mode === 'direct') {
      this.stream.streamFile(absolute, mime, req, res);
      return;
    }

    if (mode === 'remux') {
      try {
        const cached = await this.ensureRemuxCache(absolute, part);
        this.stream.streamFile(cached, 'video/mp4', req, res);
        return;
      } catch {
        this.transcode(absolute, Math.max(0, startMs), res);
        return;
      }
    }

    this.transcode(absolute, Math.max(0, startMs), res);
  }

  resolveMovieFolder(track: TrackRow): string | null {
    if (track.media_kind !== 'movie') {
      return null;
    }
    const root = this.settings.getMovieLibraryPath();
    const folder = movieFolderFromCataloguePath(track.relative_path);
    if (!root || !folder) {
      return null;
    }
    return join(root, folder);
  }

  resolveMoviePartPath(trackId: number, partIndex: number): string | null {
    try {
      return this.resolvePart(trackId, partIndex).absolute;
    } catch {
      return null;
    }
  }

  private partCount(trackId: number): number {
    const row = this.db.raw
      .prepare(`SELECT COUNT(*) AS n FROM movie_parts WHERE track_id = ?`)
      .get(trackId) as { n: number };
    return Math.max(1, row.n);
  }

  private resolvePart(trackId: number, partIndex: number): {
    track: TrackRow;
    part: MoviePartRow;
    absolute: string;
    format: VideoFormat;
  } {
    const track = this.library.getTrack(trackId);
    if (!track || track.media_kind !== 'movie') {
      throw new NotFoundException('Movie not found');
    }
    const part = this.db.raw
      .prepare(
        `SELECT * FROM movie_parts WHERE track_id = ? AND part_index = ?`,
      )
      .get(trackId, Math.max(0, partIndex)) as MoviePartRow | undefined;
    if (!part) {
      throw new NotFoundException('Movie part not found');
    }
    const root = this.settings.getMovieLibraryPath();
    if (!root) {
      throw new NotFoundException('Movies library is not configured');
    }
    const absolute = join(root, part.relative_path);
    if (!existsSync(absolute)) {
      throw new NotFoundException('Movie file is missing from the library');
    }
    const format = videoFormatForName(part.relative_path) ?? 'mp4';
    return { track, part, absolute, format };
  }

  private async probe(absolute: string): Promise<VideoProbe> {
    const cached = this.probeCache.get(absolute);
    if (cached) {
      return cached;
    }
    try {
      const { stdout } = await spawnCollect(
        this.config.ffprobePath,
        [
          '-v',
          'error',
          '-print_format',
          'json',
          '-show_streams',
          '-show_format',
          absolute,
        ],
        this.config.scanFsTimeoutMs,
      );
      const probe = parseFfprobeJson(stdout);
      this.probeCache.set(absolute, probe);
      return probe;
    } catch {
      const fallback = { container: null, videoCodec: null, audioCodec: null };
      this.probeCache.set(absolute, fallback);
      return fallback;
    }
  }

  private cacheDir(): string {
    const dir = join(this.config.repoRoot, 'data', 'video-cache');
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  private async ensureRemuxCache(
    absolute: string,
    part: MoviePartRow,
  ): Promise<string> {
    const key = createHash('sha1')
      .update(`${absolute}\u001f${part.size_bytes}\u001f${part.mtime_ms}`)
      .digest('hex');
    const output = join(this.cacheDir(), `${key}.mp4`);
    if (existsSync(output) && statSync(output).size > 0) {
      return output;
    }
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        this.config.ffmpegPath,
        [
          '-y',
          '-i',
          absolute,
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          output,
        ],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      );
      let stderr = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0 && existsSync(output)) {
          resolve();
          return;
        }
        reject(new Error(stderr.trim() || `ffmpeg remux failed (${code})`));
      });
    });
    return output;
  }

  private transcode(absolute: string, startMs: number, res: Response): void {
    const startSec = (startMs / 1000).toFixed(3);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    const child = spawn(
      this.config.ffmpegPath,
      [
        '-ss',
        startSec,
        '-i',
        absolute,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-c:a',
        'aac',
        '-ac',
        '2',
        '-movflags',
        'frag_keyframe+empty_moov+default_base_moof',
        '-f',
        'mp4',
        'pipe:1',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const stop = () => {
      if (!child.killed) {
        child.kill('SIGKILL');
      }
    };
    res.on('close', stop);
    child.stdout?.pipe(res);
    child.on('error', () => {
      stop();
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.end();
      }
    });
  }
}
