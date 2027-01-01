import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Request, Response } from 'express';
import type {
  MoviePlaybackInfoDto,
  MovieSubtitleStreamDto,
  VideoFormat,
} from '@karaokej/shared';
import { AppConfigService } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { MoviePartRow, TrackRow } from '../db/types';
import { spawnCollect } from '../external/ytdlp-cli';
import { LibraryService } from '../library/library.service';
import { StreamService } from '../stream/stream.service';
import { SettingsService } from '../settings/settings.service';
import { movieFolderFromCataloguePath, videoFormatForName } from './movie-files';
import {
  defaultAudioStream,
  defaultSubtitleStream,
  listSidecarSubtitles,
  parseEmbeddedSubtitleId,
  parseSidecarSubtitleId,
  resolveAudioStream,
  resolveSidecarPath,
  resolveSubtitleStream,
  selectedAudioNeedsRemux,
  toAudioStreamDto,
  toEmbeddedSubtitleDto,
} from './movie-streams';
import {
  decideVideoPlaybackMode,
  emptyVideoProbe,
  mimeForPlaybackMode,
  parseFfprobeJson,
  type VideoProbe,
} from './video-playback';

export interface MovieStreamSelection {
  audioId?: string | null;
  subtitleId?: string | null;
}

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

  async playbackInfo(
    trackId: number,
    partIndex = 0,
    selection: MovieStreamSelection = {},
  ): Promise<MoviePlaybackInfoDto> {
    const resolved = await this.resolvePlayback(trackId, partIndex, selection);
    return {
      trackId: resolved.track.id,
      partIndex: resolved.part.part_index,
      partCount: this.partCount(resolved.track.id),
      mode: resolved.mode,
      mime: mimeForPlaybackMode(resolved.mode, resolved.format),
      durationMs: resolved.part.duration_ms ?? resolved.track.duration_ms,
      audioStreams: resolved.audioStreams,
      subtitleStreams: resolved.subtitleStreams,
      defaultAudioId: defaultAudioStream(resolved.audioStreams)?.id ?? null,
      defaultSubtitleId:
        defaultSubtitleStream(
          resolved.subtitleStreams,
          defaultAudioStream(resolved.audioStreams)?.language ?? null,
        )?.id ?? null,
    };
  }

  async streamMovie(
    trackId: number,
    partIndex: number,
    startMs: number,
    req: Request,
    res: Response,
    selection: MovieStreamSelection = {},
  ): Promise<void> {
    const resolved = await this.resolvePlayback(trackId, partIndex, selection);

    if (resolved.mode === 'direct') {
      this.stream.streamFile(resolved.absolute, resolved.mime, req, res);
      return;
    }

    if (resolved.mode === 'remux') {
      try {
        const cached = await this.ensureRemuxCache(
          resolved.absolute,
          resolved.part,
          resolved.probe.videoIndex ?? null,
          resolved.audio?.index ?? null,
        );
        this.stream.streamFile(cached, 'video/mp4', req, res);
        return;
      } catch {
        this.transcode(resolved, Math.max(0, startMs), res);
        return;
      }
    }

    this.transcode(resolved, Math.max(0, startMs), res);
  }

  async streamSubtitles(
    trackId: number,
    partIndex: number,
    subtitleId: string,
    res: Response,
  ): Promise<void> {
    const resolved = await this.resolvePlayback(trackId, partIndex, {
      subtitleId,
    });
    const subtitle = resolved.subtitleStreams.find(
      (stream) => stream.id === subtitleId,
    );
    if (!subtitle || subtitle.kind !== 'text') {
      throw new NotFoundException('Text subtitle not found');
    }
    const cacheKey = createHash('sha1')
      .update(
        `${resolved.absolute}\u001f${resolved.part.size_bytes}\u001f${resolved.part.mtime_ms}\u001f${subtitle.id}`,
      )
      .digest('hex');
    const cachePath = join(this.cacheDir(), `${cacheKey}.vtt`);
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (existsSync(cachePath) && statSync(cachePath).size > 0) {
      res.end(readFileSync(cachePath, 'utf8'));
      return;
    }
    const args = this.subtitleExtractArgs(resolved, subtitle);
    await new Promise<void>((resolve, reject) => {
      const child = spawn(this.config.ffmpegPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      const stop = () => {
        if (!child.killed) {
          child.kill('SIGKILL');
        }
      };
      res.on('close', stop);
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
        if (!res.writableEnded) {
          res.write(chunk);
        }
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on('error', (err) => {
        stop();
        reject(err);
      });
      child.on('close', (code) => {
        if (code === 0) {
          writeFileSync(cachePath, stdout, 'utf8');
          if (!res.writableEnded) {
            res.end();
          }
          resolve();
          return;
        }
        if (!res.headersSent) {
          reject(new Error(stderr.trim() || `ffmpeg subtitle extract failed (${code})`));
          return;
        }
        if (!res.writableEnded) {
          res.end();
        }
        resolve();
      });
    });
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

  private async resolvePlayback(
    trackId: number,
    partIndex: number,
    selection: MovieStreamSelection,
  ) {
    const { track, part, absolute, format } = this.resolvePart(
      trackId,
      partIndex,
    );
    const probe = await this.probe(absolute);
    const folder = this.resolveMovieFolder(track);
    const sidecarStreams = folder
      ? await listSidecarSubtitles(folder, basename(part.relative_path))
      : [];
    const audioStreams = (probe.audioStreams ?? []).map(toAudioStreamDto);
    const subtitleStreams = [
      ...(probe.subtitleStreams ?? []).map(toEmbeddedSubtitleDto),
      ...sidecarStreams,
    ];
    const audio = resolveAudioStream(audioStreams, selection.audioId);
    const subtitle = resolveSubtitleStream(
      subtitleStreams,
      selection.subtitleId,
      audio?.language ?? defaultAudioStream(audioStreams)?.language ?? null,
    );
    const burnIn = subtitle?.kind === 'image';
    let mode = decideVideoPlaybackMode(format, probe, {
      audioCodec: audio?.codec ?? probe.audioCodec,
      burnIn,
    });
    if (mode === 'direct' && selectedAudioNeedsRemux(probe, audio)) {
      mode = 'remux';
    }
    return {
      track,
      part,
      absolute,
      format,
      probe,
      folder,
      audioStreams,
      subtitleStreams,
      audio,
      subtitle,
      burnIn,
      mode,
      mime: mimeForPlaybackMode(mode, format),
    };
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
      const fallback = emptyVideoProbe();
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
    videoIndex: number | null,
    audioIndex: number | null,
  ): Promise<string> {
    const key = createHash('sha1')
      .update(
        `${absolute}\u001f${part.size_bytes}\u001f${part.mtime_ms}\u001f${videoIndex ?? 'v'}\u001f${audioIndex ?? 'a'}`,
      )
      .digest('hex');
    const output = join(this.cacheDir(), `${key}.mp4`);
    if (existsSync(output) && statSync(output).size > 0) {
      return output;
    }
    const args = ['-y', '-i', absolute];
    if (videoIndex != null) {
      args.push('-map', `0:${videoIndex}`);
    }
    if (audioIndex != null) {
      args.push('-map', `0:${audioIndex}`);
    }
    args.push('-c', 'copy', '-movflags', '+faststart', output);
    await new Promise<void>((resolve, reject) => {
      const child = spawn(this.config.ffmpegPath, args, {
        stdio: ['ignore', 'ignore', 'pipe'],
      });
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

  private transcode(
    resolved: Awaited<ReturnType<VideoStreamService['resolvePlayback']>>,
    startMs: number,
    res: Response,
  ): void {
    const startSec = (startMs / 1000).toFixed(3);
    const args: string[] = [];
    if (startMs > 0) {
      args.push('-ss', startSec);
    }
    args.push('-i', resolved.absolute);

    let sidecarPath: string | null = null;
    if (resolved.burnIn && resolved.subtitle?.source === 'sidecar') {
      const relative = parseSidecarSubtitleId(resolved.subtitle.id);
      sidecarPath =
        relative && resolved.folder
          ? resolveSidecarPath(resolved.folder, relative)
          : null;
      if (!sidecarPath || !existsSync(sidecarPath)) {
        throw new BadRequestException('Sidecar subtitle is missing');
      }
      if (startMs > 0) {
        args.push('-ss', startSec);
      }
      args.push('-i', sidecarPath);
    }

    if (resolved.burnIn && resolved.subtitle) {
      const overlayInput =
        resolved.subtitle.source === 'sidecar'
          ? '[1:0]'
          : `[0:${resolved.subtitle.index}]`;
      args.push(
        '-filter_complex',
        `[0:v:0]${overlayInput}overlay=eof_action=pass[v]`,
        '-map',
        '[v]',
      );
    } else if (resolved.probe.videoIndex != null) {
      args.push('-map', `0:${resolved.probe.videoIndex}`);
    } else {
      args.push('-map', '0:v:0');
    }
    if (resolved.audio) {
      args.push('-map', `0:${resolved.audio.index}`);
    }

    args.push(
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
    );

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    const child = spawn(this.config.ffmpegPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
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

  private subtitleExtractArgs(
    resolved: Awaited<ReturnType<VideoStreamService['resolvePlayback']>>,
    subtitle: MovieSubtitleStreamDto,
  ): string[] {
    if (subtitle.source === 'sidecar') {
      const relative = parseSidecarSubtitleId(subtitle.id);
      const sidecarPath =
        relative && resolved.folder
          ? resolveSidecarPath(resolved.folder, relative)
          : null;
      if (!sidecarPath || !existsSync(sidecarPath)) {
        throw new NotFoundException('Sidecar subtitle is missing');
      }
      return ['-i', sidecarPath, '-f', 'webvtt', 'pipe:1'];
    }
    const index = parseEmbeddedSubtitleId(subtitle.id);
    if (index == null) {
      throw new NotFoundException('Text subtitle not found');
    }
    return [
      '-i',
      resolved.absolute,
      '-map',
      `0:${index}`,
      '-vn',
      '-an',
      '-f',
      'webvtt',
      'pipe:1',
    ];
  }
}
