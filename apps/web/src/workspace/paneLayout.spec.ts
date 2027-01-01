import { describe, expect, it } from 'vitest';
import {
  COLLAPSE_THRESHOLD_PX,
  MIN_EXPANDED_PX,
  RAIL_PX,
  applySplitterDrag,
  defaultLayout,
  displayedWidth,
  expandPane,
  expandedCount,
  fitLayoutToWidth,
  splitterCount,
  SPLITTER_PX,
} from './paneLayout';

describe('paneLayout', () => {
  it('resizes adjacent panes when the splitter moves', () => {
    const start = defaultLayout(1400);
    const next = applySplitterDrag(start, 0, 40, 1400);
    expect(next.widths.library).toBeGreaterThan(start.widths.library);
    expect(next.widths.playlists).toBeLessThan(start.widths.playlists);
    expect(next.collapsed.library).toBe(false);
    expect(next.collapsed.playlists).toBe(false);
  });

  it('collapses a pane dragged below the threshold', () => {
    const start = defaultLayout(1400);
    start.widths.playlists = COLLAPSE_THRESHOLD_PX + 10;
    const next = applySplitterDrag(start, 0, 40, 1400);
    expect(next.collapsed.playlists).toBe(true);
    expect(next.widths.playlists).toBeGreaterThanOrEqual(MIN_EXPANDED_PX);
  });

  it('restores the previous width when expanding a collapsed pane', () => {
    const start = defaultLayout(1400);
    const previous = start.widths.queue;
    const collapsed = fitLayoutToWidth(
      {
        widths: { ...start.widths },
        collapsed: { ...start.collapsed, queue: true },
      },
      1400,
    );
    expect(collapsed.widths.queue).toBe(previous);
    const next = expandPane(collapsed, 'queue', 1400);
    expect(next.collapsed.queue).toBe(false);
    expect(next.widths.queue).toBe(previous);
    const displayed = (['library', 'playlists', 'queue', 'nowPlaying'] as const).reduce(
      (sum, pane) => sum + displayedWidth(next, pane),
      0,
    );
    expect(displayed + splitterCount() * SPLITTER_PX).toBe(1400);
  });

  it('keeps the last expanded pane open', () => {
    const start = defaultLayout(1400);
    start.collapsed.playlists = true;
    start.collapsed.queue = true;
    start.collapsed.nowPlaying = true;
    const next = applySplitterDrag(start, 0, 400, 1400);
    expect(expandedCount(next)).toBeGreaterThanOrEqual(1);
    expect(next.collapsed.library).toBe(false);
    expect(next.widths.library).toBeGreaterThanOrEqual(MIN_EXPANDED_PX);
  });

  it('uses a rail width for collapsed panes', () => {
    expect(RAIL_PX).toBeLessThan(COLLAPSE_THRESHOLD_PX);
  });
});
