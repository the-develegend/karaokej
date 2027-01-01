export interface MovieNfoMetadata {
  title: string | null;
  year: number | null;
  plot: string | null;
  genres: string[];
  runtimeMinutes: number | null;
  rating: number | null;
  language: string | null;
}

function firstTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  const value = match?.[1]?.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  return value ? value : null;
}

function allTags(xml: string, tag: string): string[] {
  const values: string[] = [];
  const seen = new Set<string>();
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi');
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) {
    const value = match[1]
      ?.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .trim();
    if (!value) {
      continue;
    }
    const key = value.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    values.push(value);
  }
  return values;
}

function parseYear(raw: string | null): number | null {
  if (!raw) {
    return null;
  }
  const match = raw.trim().match(/^(\d{4})\b/);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  return year > 0 && year <= 9999 ? year : null;
}

function parsePositiveNumber(raw: string | null): number | null {
  if (!raw) {
    return null;
  }
  const value = Number(raw.trim());
  return Number.isFinite(value) && value > 0 ? value : null;
}

function usableLanguage(raw: string | null): string | null {
  if (!raw) {
    return null;
  }
  const value = raw.trim();
  if (!value) {
    return null;
  }
  const key = value.toLowerCase();
  if (key === 'und' || key === 'unk' || key === 'unknown' || key === 'undefined') {
    return null;
  }
  return value;
}

function audioLanguageFromNfo(xml: string): string | null {
  const details = xml.match(/<streamdetails\b[\s\S]*?<\/streamdetails>/i)?.[0];
  if (!details) {
    return null;
  }
  const audioBlocks = details.match(/<audio\b[\s\S]*?<\/audio>/gi) ?? [];
  let fallback: string | null = null;
  for (const block of audioBlocks) {
    const language = usableLanguage(firstTag(block, 'language'));
    if (!language) {
      continue;
    }
    if (/<default>\s*true\s*<\/default>/i.test(block)) {
      return language;
    }
    fallback ??= language;
  }
  return fallback;
}

function movieLanguageFromNfo(xml: string): string | null {
  const withoutFileinfo = xml.replace(/<fileinfo\b[\s\S]*?<\/fileinfo>/gi, '');
  return (
    audioLanguageFromNfo(xml) ??
    usableLanguage(firstTag(withoutFileinfo, 'language'))
  );
}

/** Parse a Kodi-style movie.nfo document. Unknown or empty files yield nulls. */
export function parseMovieNfo(xml: string): MovieNfoMetadata {
  const title = firstTag(xml, 'title');
  const year =
    parseYear(firstTag(xml, 'year')) ??
    parseYear(firstTag(xml, 'premiered')) ??
    parseYear(firstTag(xml, 'releasedate'));
  const runtimeMinutes = parsePositiveNumber(firstTag(xml, 'runtime'));
  const ratingRaw = parsePositiveNumber(firstTag(xml, 'rating'));
  const rating =
    ratingRaw == null ? null : Math.max(0, Math.min(10, Math.round(ratingRaw)));
  return {
    title,
    year,
    plot: firstTag(xml, 'plot'),
    genres: allTags(xml, 'genre'),
    runtimeMinutes,
    rating,
    language: movieLanguageFromNfo(xml),
  };
}

export function movieTitleFromFolder(folderName: string): string {
  return folderName.replace(/\s+/g, ' ').trim() || folderName;
}
