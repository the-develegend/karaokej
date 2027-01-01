import { Injectable, NotFoundException } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { NowPlayingDto } from '@karaokej/shared';
import { CoverService } from '../covers/cover.service';
import { FanartService } from '../covers/fanart.service';
import { TrackRow } from '../db/types';
import { parseAlbumNfo } from '../library/album-nfo';
import { LibraryService } from '../library/library.service';
import { parseMovieNfo } from '../movies/movie-nfo';
import { VideoStreamService } from '../movies/video-stream.service';
import { AppConfigService } from '../config/app-config.service';

@Injectable()
export class NowPlayingService {
  constructor(
    private readonly library: LibraryService,
    private readonly covers: CoverService,
    private readonly fanart: FanartService,
    private readonly videoStream: VideoStreamService,
    private readonly config: AppConfigService,
  ) {}

  async getForTrack(trackId: number): Promise<NowPlayingDto> {
    const track = this.library.getTrack(trackId);
    if (!track || track.available !== 1) {
      throw new NotFoundException('Track not found');
    }

    const isMovie = track.media_kind === 'movie';
    const cover = track.cover_group
      ? await this.covers.ensureResolved(track.cover_group)
      : { status: 'none' as const, hash: null };
    const fanart = await this.fanart.ensureForTrack(track);

    let artworkKind: NowPlayingDto['artworkKind'] = 'none';
    let artworkUrl: string | null = null;
    let artworkVersion: string | null = null;

    if (cover.status === 'ready' && cover.hash && track.cover_group) {
      artworkKind = isMovie ? 'poster' : 'cover';
      artworkVersion = cover.hash;
      artworkUrl = `/api/covers/${track.cover_group}/lg?v=${cover.hash}`;
    } else if (fanart.status === 'ready' && fanart.hash && track.cover_group) {
      artworkKind = 'fanart';
      artworkVersion = fanart.hash;
      artworkUrl = `/api/fanart/${track.cover_group}/lg?v=${fanart.hash}`;
    }

    return {
      trackId: track.id,
      artworkKind,
      artworkUrl,
      artworkVersion,
      plot: isMovie ? await this.moviePlot(track) : null,
      albumReview: isMovie ? null : await this.albumReview(track),
    };
  }

  private async moviePlot(track: TrackRow): Promise<string | null> {
    const stored = track.plot?.trim();
    if (stored) {
      return stored;
    }
    const folder = this.videoStream.resolveMovieFolder(track);
    if (!folder) {
      return null;
    }
    try {
      const xml = await readFile(join(folder, 'movie.nfo'), 'utf8');
      return parseMovieNfo(xml).plot;
    } catch {
      return null;
    }
  }

  private async albumReview(track: TrackRow): Promise<string | null> {
    const absolute = this.config.resolveUnderLibrary(track.relative_path);
    if (!absolute) {
      return null;
    }
    try {
      const xml = await readFile(join(dirname(absolute), 'album.nfo'), 'utf8');
      return parseAlbumNfo(xml).review;
    } catch {
      return null;
    }
  }
}
