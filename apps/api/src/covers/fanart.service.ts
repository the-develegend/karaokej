import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { AppConfigService } from '../config/app-config.service';
import { TrackRow } from '../db/types';
import { VideoStreamService } from '../movies/video-stream.service';
import { detectCoverFormat, type CoverFormat } from './cover-thumbnails';
import { pickFanartName } from './fanart-files';
import { FANART_LONG_EDGE, renderFanart } from './fanart-thumbnails';

export interface ResolvedFanart {
  status: 'ready' | 'none' | 'error';
  hash: string | null;
  format: CoverFormat;
}

@Injectable()
export class FanartService {
  private readonly logger = new Logger(FanartService.name);
  private formatPromise: Promise<CoverFormat> | null = null;
  private readonly resolved = new Map<string, ResolvedFanart>();

  constructor(
    private readonly config: AppConfigService,
    private readonly videoStream: VideoStreamService,
  ) {}

  format(): Promise<CoverFormat> {
    if (!this.formatPromise) {
      this.formatPromise = detectCoverFormat(
        this.config.ffmpegPath,
        this.config.coverTimeoutMs,
      );
    }
    return this.formatPromise;
  }

  fanartPath(hash: string, format: CoverFormat): string {
    return join(
      this.cacheRoot(),
      hash.slice(0, 2),
      `${hash}-${FANART_LONG_EDGE}.${format}`,
    );
  }

  async ensureForTrack(track: TrackRow): Promise<ResolvedFanart> {
    const format = await this.format();
    const groupKey = track.cover_group?.trim();
    if (!groupKey) {
      return { status: 'none', hash: null, format };
    }
    const cached = this.resolved.get(groupKey);
    if (cached?.status === 'ready' && cached.hash && existsSync(this.fanartPath(cached.hash, cached.format))) {
      return cached;
    }

    const folder = this.folderForTrack(track);
    if (!folder) {
      const none = { status: 'none' as const, hash: null, format };
      this.resolved.set(groupKey, none);
      return none;
    }

    try {
      const source = await this.loadFanart(folder);
      if (!source) {
        const none = { status: 'none' as const, hash: null, format };
        this.resolved.set(groupKey, none);
        return none;
      }
      const hash = createHash('sha256').update(source.data).digest('hex');
      const target = this.fanartPath(hash, format);
      if (!existsSync(target)) {
        const rendered = await renderFanart(source.data, {
          ffmpegPath: this.config.ffmpegPath,
          timeoutMs: this.config.coverTimeoutMs,
          format,
        });
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, rendered);
      }
      const ready = { status: 'ready' as const, hash, format };
      this.resolved.set(groupKey, ready);
      return ready;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Fanart resolution failed for ${groupKey}: ${message}`);
      return { status: 'error', hash: null, format };
    }
  }

  private cacheRoot(): string {
    const root = join(this.config.coverCachePath, 'fanart');
    mkdirSync(root, { recursive: true });
    return root;
  }

  private folderForTrack(track: TrackRow): string | null {
    if (track.media_kind === 'movie') {
      return this.videoStream.resolveMovieFolder(track);
    }
    const absolute = this.config.resolveUnderLibrary(track.relative_path);
    return absolute ? dirname(absolute) : null;
  }

  private async loadFanart(
    folder: string,
  ): Promise<{ data: Buffer; path: string } | null> {
    let names: string[] = [];
    try {
      names = await readdir(folder);
    } catch {
      return null;
    }
    const fanart = pickFanartName(names);
    if (!fanart) {
      return null;
    }
    const path = join(folder, fanart);
    try {
      const data = await readFile(path);
      if (data.length === 0) {
        return null;
      }
      return { data, path };
    } catch {
      return null;
    }
  }
}
