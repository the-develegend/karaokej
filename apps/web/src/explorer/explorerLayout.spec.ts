import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EXPLORER_PAGE_SIZE_GRID,
  EXPLORER_PAGE_SIZE_LIST,
  explorerPageSize,
  readExplorerLayouts,
  remapExplorerPage,
  writeExplorerLayout,
} from './explorerLayout';
import { albumRowEndIndex, shouldRenderAlbumExpansionAfter } from './albumGridExpansion';

function createStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('explorerLayout', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createStorageMock());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses 15 for list and 24 for grid', () => {
    expect(explorerPageSize('list')).toBe(EXPLORER_PAGE_SIZE_LIST);
    expect(explorerPageSize('grid')).toBe(EXPLORER_PAGE_SIZE_GRID);
  });

  it('defaults each tab to list', () => {
    expect(readExplorerLayouts()).toEqual({
      tracks: 'list',
      albums: 'list',
      movies: 'list',
    });
  });

  it('persists layout per tab', () => {
    writeExplorerLayout('tracks', 'grid');
    expect(readExplorerLayouts().tracks).toBe('grid');
    expect(readExplorerLayouts().albums).toBe('list');
  });

  it('falls back when storage is invalid', () => {
    localStorage.setItem('karaokej.explorerLayout', '{not-json');
    expect(readExplorerLayouts().tracks).toBe('list');
  });

  it('remaps page when page size changes', () => {
    expect(remapExplorerPage(1, 15, 24)).toBe(1);
    expect(remapExplorerPage(2, 15, 24)).toBe(1);
    expect(remapExplorerPage(3, 15, 24)).toBe(2);
    expect(remapExplorerPage(2, 24, 15)).toBe(2);
  });
});

describe('albumGridExpansion', () => {
  it('finds the last index in a row', () => {
    expect(albumRowEndIndex(0, 4, 10)).toBe(3);
    expect(albumRowEndIndex(5, 4, 10)).toBe(7);
    expect(albumRowEndIndex(8, 4, 10)).toBe(9);
  });

  it('renders expansion after the row end of the expanded album', () => {
    expect(shouldRenderAlbumExpansionAfter(3, 1, 4, 8)).toBe(true);
    expect(shouldRenderAlbumExpansionAfter(2, 1, 4, 8)).toBe(false);
    expect(shouldRenderAlbumExpansionAfter(7, 5, 4, 8)).toBe(true);
  });
});