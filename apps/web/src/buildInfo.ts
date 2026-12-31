declare const __KARAOKEJ_VERSION__: string;
declare const __KARAOKEJ_BUILT_AT__: string;

export interface BuildInfo {
  version: string;
  builtAt: string | null;
}

export function getBuildInfo(): BuildInfo {
  const version =
    typeof __KARAOKEJ_VERSION__ === 'string' && __KARAOKEJ_VERSION__.trim()
      ? __KARAOKEJ_VERSION__.trim()
      : '0.0.0';
  const raw =
    typeof __KARAOKEJ_BUILT_AT__ === 'string' ? __KARAOKEJ_BUILT_AT__.trim() : '';
  return {
    version,
    builtAt: raw || null,
  };
}

/** e.g. "4 Dec 2026, 10:15 UTC" */
export function formatBuildDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const formatted = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(date);
  return formatted.replace(',', '');
}
