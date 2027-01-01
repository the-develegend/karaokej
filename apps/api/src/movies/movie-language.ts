const LANGUAGE_ALIASES: Record<string, string> = {
  jp: 'ja',
  ger: 'de',
  deu: 'de',
  eng: 'en',
  fre: 'fr',
  fra: 'fr',
  spa: 'es',
  ita: 'it',
  dut: 'nl',
  nld: 'nl',
  por: 'pt',
  rus: 'ru',
  chi: 'zh',
  zho: 'zh',
  jpn: 'ja',
  kor: 'ko',
  swe: 'sv',
  nor: 'no',
  dan: 'da',
  fin: 'fi',
  pol: 'pl',
  cze: 'cs',
  ces: 'cs',
  hun: 'hu',
  rum: 'ro',
  ron: 'ro',
  gre: 'el',
  ell: 'el',
  tur: 'tr',
  ara: 'ar',
  heb: 'he',
  hin: 'hi',
  tha: 'th',
  vie: 'vi',
  fas: 'fa',
  per: 'fa',
};

const IGNORED_LANGUAGE_CODES = new Set(['und', 'unk', 'unknown', 'mis', 'zxx', 'mul']);

/** Normalize ISO 639 and folder codes to a short language key such as `de` or `en`. */
export function normalizeMovieLanguage(
  raw: string | null | undefined,
): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim().toLowerCase().replace(/_/g, '-');
  if (!trimmed) {
    return null;
  }
  const primary = trimmed.split('-')[0] ?? trimmed;
  if (IGNORED_LANGUAGE_CODES.has(primary)) {
    return null;
  }
  const aliased = LANGUAGE_ALIASES[primary] ?? primary;
  if (!/^[a-z]{2,3}$/.test(aliased)) {
    return null;
  }
  return aliased;
}

/** Read a trailing folder tag such as `(de)`, `(en)`, or `(jp)`. */
export function languageFromMovieFolder(
  folderName: string | null | undefined,
): string | null {
  if (!folderName) {
    return null;
  }
  const match = folderName.trim().match(/\(([a-z]{2,3})\)\s*$/i);
  return normalizeMovieLanguage(match?.[1] ?? null);
}

export function resolveMovieLanguage(input: {
  nfoLanguage?: string | null;
  folderName?: string | null;
}): string | null {
  return (
    normalizeMovieLanguage(input.nfoLanguage) ??
    languageFromMovieFolder(input.folderName)
  );
}

/** Folder suffixes that normalize to this language, such as `ja` and `jp`. */
export function folderSuffixesForMovieLanguage(code: string): string[] {
  const normalized = normalizeMovieLanguage(code);
  if (!normalized) {
    return [];
  }
  const suffixes = new Set<string>([normalized]);
  for (const [alias, canonical] of Object.entries(LANGUAGE_ALIASES)) {
    if (canonical === normalized) {
      suffixes.add(alias);
    }
  }
  return [...suffixes];
}
