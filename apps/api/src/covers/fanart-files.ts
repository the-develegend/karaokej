export const FANART_NAMES = ['fanart.jpg', 'fanart.png'] as const;

export function pickFanartName(fileNames: string[]): string | null {
  const lower = new Map(fileNames.map((name) => [name.toLowerCase(), name]));
  for (const candidate of FANART_NAMES) {
    const match = lower.get(candidate);
    if (match) {
      return match;
    }
  }
  return null;
}
