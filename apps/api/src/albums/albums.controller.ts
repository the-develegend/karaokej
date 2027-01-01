import { Controller, Get, Query } from '@nestjs/common';
import { parseAlbumSort, parseTagName } from '@karaokej/shared';
import { LibraryService } from '../library/library.service';

function tagKeysFromQuery(tags?: string | string[]): string[] {
  const raw = tags == null ? [] : Array.isArray(tags) ? tags : tags.split(',');
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const parsed = parseTagName(item);
    if (!parsed || seen.has(parsed.key)) {
      continue;
    }
    seen.add(parsed.key);
    keys.push(parsed.key);
  }
  return keys;
}

@Controller('albums')
export class AlbumsController {
  constructor(private readonly library: LibraryService) {}

  @Get()
  search(
    @Query('q') q = '',
    @Query('page') page = '1',
    @Query('limit') limit = '15',
    @Query('minRating') minRating?: string,
    @Query('hideDuplicates') hideDuplicates?: string,
    @Query('tags') tags?: string | string[],
    @Query('sort') sort?: string,
    @Query('locate') locate?: string,
    @Query('key') key?: string,
  ) {
    const parsed =
      minRating == null || minRating === '' ? undefined : Number(minRating);
    const dedupe =
      hideDuplicates === '1' ||
      hideDuplicates === 'true' ||
      hideDuplicates === 'yes';
    const tagKeys = tagKeysFromQuery(tags);
    const albumSort = parseAlbumSort(sort);
    if (
      (locate === '1' || locate === 'true' || locate === 'yes') &&
      key?.trim()
    ) {
      const located = this.library.locateAlbum(
        key,
        q,
        Number(limit) || 15,
        parsed,
        dedupe,
        tagKeys,
        albumSort,
      );
      if (!located) {
        return { key: key.trim(), page: 1 };
      }
      return located;
    }
    return this.library.searchAlbums(
      q,
      Number(page) || 1,
      Number(limit) || 15,
      parsed,
      dedupe,
      tagKeys,
      albumSort,
    );
  }
}