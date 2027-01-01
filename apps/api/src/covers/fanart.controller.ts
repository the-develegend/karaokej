import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { FanartService } from './fanart.service';
import { LibraryService } from '../library/library.service';
import type { CoverFormat } from './cover-thumbnails';

const MIME: Record<CoverFormat, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
};

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

@Controller('fanart')
export class FanartController {
  constructor(
    private readonly fanart: FanartService,
    private readonly library: LibraryService,
  ) {}

  @Get(':groupKey/:size')
  async image(
    @Param('groupKey') groupKey: string,
    @Param('size') size: string,
    @Query('v') version: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (!/^[a-f0-9]{8,64}$/.test(groupKey)) {
      throw new BadRequestException('Invalid fanart key');
    }
    const sizeKey = size.replace(/\.(webp|jpg|jpeg)$/i, '');
    if (sizeKey !== 'lg') {
      throw new BadRequestException('Invalid fanart size');
    }

    const track = this.library.getTrackByCoverGroup(groupKey);
    if (!track) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(204).end();
      return;
    }

    const resolved = await this.fanart.ensureForTrack(track);
    if (resolved.status !== 'ready' || !resolved.hash) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(204).end();
      return;
    }

    const path = this.fanart.fanartPath(resolved.hash, resolved.format);
    if (!existsSync(path)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(204).end();
      return;
    }

    const pinned = version === resolved.hash;
    res.setHeader('Content-Type', MIME[resolved.format]);
    res.setHeader('Content-Length', statSync(path).size);
    res.setHeader('ETag', `"${resolved.hash}-lg"`);
    res.setHeader('Cache-Control', pinned ? IMMUTABLE_CACHE : 'no-cache');
    createReadStream(path).pipe(res);
  }
}
