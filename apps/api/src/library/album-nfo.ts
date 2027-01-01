export interface AlbumNfoMetadata {
  review: string | null;
}

function firstTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  const value = match?.[1]?.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  return value ? value : null;
}

/** Parse a Kodi-style album.nfo document. Unknown or empty files yield nulls. */
export function parseAlbumNfo(xml: string): AlbumNfoMetadata {
  return {
    review: firstTag(xml, 'review') ?? firstTag(xml, 'plot'),
  };
}
