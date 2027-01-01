export type ExplorerLayout = 'list' | 'grid';
export type ExplorerViewTab = 'tracks' | 'albums' | 'movies';

export const EXPLORER_PAGE_SIZE_LIST = 15;
export const EXPLORER_PAGE_SIZE_GRID = 24;

const STORAGE_KEY = 'karaokej.explorerLayout';

const DEFAULT_LAYOUTS: Record<ExplorerViewTab, ExplorerLayout> = {
  tracks: 'list',
  albums: 'list',
  movies: 'list',
};

function isExplorerLayout(value: string): value is ExplorerLayout {
  return value === 'list' || value === 'grid';
}

function isExplorerViewTab(value: string): value is ExplorerViewTab {
  return value === 'tracks' || value === 'albums' || value === 'movies';
}

export function explorerPageSize(layout: ExplorerLayout): number {
  return layout === 'grid' ? EXPLORER_PAGE_SIZE_GRID : EXPLORER_PAGE_SIZE_LIST;
}

export function remapExplorerPage(
  currentPage: number,
  oldLimit: number,
  newLimit: number,
): number {
  if (oldLimit === newLimit) {
    return currentPage;
  }
  return Math.floor(((currentPage - 1) * oldLimit) / newLimit) + 1;
}

export type ExplorerLayouts = Record<ExplorerViewTab, ExplorerLayout>;

export function readExplorerLayouts(): ExplorerLayouts {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_LAYOUTS };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_LAYOUTS };
    }
    const record = parsed as Record<string, unknown>;
    const next = { ...DEFAULT_LAYOUTS };
    for (const tab of Object.keys(DEFAULT_LAYOUTS) as ExplorerViewTab[]) {
      const value = record[tab];
      if (typeof value === 'string' && isExplorerLayout(value)) {
        next[tab] = value;
      }
    }
    return next;
  } catch {
    return { ...DEFAULT_LAYOUTS };
  }
}

export function writeExplorerLayout(tab: ExplorerViewTab, layout: ExplorerLayout): void {
  if (!isExplorerViewTab(tab) || !isExplorerLayout(layout)) {
    return;
  }
  const current = readExplorerLayouts();
  current[tab] = layout;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* private mode */
  }
}