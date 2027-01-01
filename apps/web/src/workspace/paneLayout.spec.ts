import { describe, expect, it } from 'vitest';
import {
  COLLAPSE_THRESHOLD_PX,
  MIN_EXPANDED_PX,
  RAIL_PX,
  applySplitterDrag,
  applySplitterStep,
  isSplitterDisabled,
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

  it('collapses a pane again after it was re-expanded', () => {
    let layout = defaultLayout(2600);
    for (let round = 0; round < 3; round += 1) {
      const start = layout;
      const distance = start.widths.nowPlaying - COLLAPSE_THRESHOLD_PX + 5;
      for (let delta = 0; delta <= distance + 4; delta += 4) {
        layout = applySplitterDrag(start, 2, delta, 2600);
      }
      expect(layout.collapsed.nowPlaying).toBe(true);
      expect(layout.widths.nowPlaying).toBe(start.widths.nowPlaying);
      layout = expandPane(layout, 'nowPlaying', 2600);
      expect(layout.collapsed.nowPlaying).toBe(false);
    }
  });

  it('keeps other panes fixed while holding at minimum width', () => {
    const start = defaultLayout(1400);
    const next = applySplitterDrag(start, 2, start.widths.nowPlaying - 140, 1400);
    expect(next.widths.nowPlaying).toBe(MIN_EXPANDED_PX);
    expect(next.widths.library).toBe(start.widths.library);
    expect(next.widths.playlists).toBe(start.widths.playlists);
  });

  it('locks splitters next to a collapsed pane until it is expanded', () => {
    const start = defaultLayout(1400);
    const collapsed = applySplitterDrag(start, 2, 1000, 1400);
    expect(isSplitterDisabled(collapsed, 2)).toBe(true);
    expect(isSplitterDisabled(collapsed, 1)).toBe(false);
    expect(applySplitterDrag(collapsed, 2, -300, 1400)).toBe(collapsed);
    expect(applySplitterStep(collapsed, 2, -16, 1400)).toBe(collapsed);
    expect(isSplitterDisabled(expandPane(collapsed, 'nowPlaying', 1400), 2)).toBe(false);
  });

  it('collapses with repeated keyboard steps', () => {
    let layout = defaultLayout(1400);
    for (let i = 0; i < 40; i += 1) {
      layout = applySplitterStep(layout, 2, 16, 1400);
    }
    expect(layout.collapsed.nowPlaying).toBe(true);
  });
});
