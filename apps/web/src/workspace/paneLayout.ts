export const WORKSPACE_SPLIT_PANES = [
  'library',
  'playlists',
  'queue',
  'nowPlaying',
] as const;

export type WorkspaceSplitPaneId = (typeof WORKSPACE_SPLIT_PANES)[number];

export const PANE_LABELS: Record<WorkspaceSplitPaneId, string> = {
  library: 'Explorer',
  playlists: 'Playlists',
  queue: 'Queue',
  nowPlaying: 'Now Playing',
};

export const COLLAPSE_THRESHOLD_PX = 120;
export const MIN_EXPANDED_PX = 160;
export const RAIL_PX = 36;
export const SPLITTER_PX = 6;
export const WORKSPACE_PANES_KEY = 'karaokej.workspacePanes';

const DEFAULT_WEIGHTS: Record<WorkspaceSplitPaneId, number> = {
  library: 1.2,
  playlists: 0.75,
  queue: 0.75,
  nowPlaying: 0.9,
};

export interface WorkspacePaneLayout {
  widths: Record<WorkspaceSplitPaneId, number>;
  collapsed: Record<WorkspaceSplitPaneId, boolean>;
}

function emptyCollapsed(): Record<WorkspaceSplitPaneId, boolean> {
  return {
    library: false,
    playlists: false,
    queue: false,
    nowPlaying: false,
  };
}

export function splitterCount(): number {
  return WORKSPACE_SPLIT_PANES.length - 1;
}

export function displayedWidth(
  layout: WorkspacePaneLayout,
  pane: WorkspaceSplitPaneId,
): number {
  return layout.collapsed[pane] ? RAIL_PX : layout.widths[pane];
}

export function expandedCount(layout: WorkspacePaneLayout): number {
  return WORKSPACE_SPLIT_PANES.filter((pane) => !layout.collapsed[pane]).length;
}

export function defaultLayout(containerWidth: number): WorkspacePaneLayout {
  const available = Math.max(
    MIN_EXPANDED_PX * WORKSPACE_SPLIT_PANES.length,
    containerWidth - splitterCount() * SPLITTER_PX,
  );
  const weightSum = WORKSPACE_SPLIT_PANES.reduce(
    (sum, pane) => sum + DEFAULT_WEIGHTS[pane],
    0,
  );
  const widths = { ...DEFAULT_WEIGHTS };
  for (const pane of WORKSPACE_SPLIT_PANES) {
    widths[pane] = Math.max(
      MIN_EXPANDED_PX,
      Math.round((available * DEFAULT_WEIGHTS[pane]) / weightSum),
    );
  }
  return fitLayoutToWidth({ widths, collapsed: emptyCollapsed() }, containerWidth);
}

export function fitLayoutToWidth(
  layout: WorkspacePaneLayout,
  containerWidth: number,
): WorkspacePaneLayout {
  const next: WorkspacePaneLayout = {
    widths: { ...layout.widths },
    collapsed: { ...layout.collapsed },
  };
  const rails = WORKSPACE_SPLIT_PANES.filter((pane) => next.collapsed[pane]).length;
  const expanded = WORKSPACE_SPLIT_PANES.filter((pane) => !next.collapsed[pane]);
  const reserved = rails * RAIL_PX + splitterCount() * SPLITTER_PX;
  const available = Math.max(expanded.length * MIN_EXPANDED_PX, containerWidth - reserved);
  const current = expanded.reduce((sum, pane) => sum + Math.max(1, next.widths[pane]), 0);
  if (expanded.length === 0 || current <= 0) {
    return next;
  }
  let assigned = 0;
  expanded.forEach((pane, index) => {
    if (index === expanded.length - 1) {
      next.widths[pane] = Math.max(MIN_EXPANDED_PX, available - assigned);
      return;
    }
    const width = Math.max(
      MIN_EXPANDED_PX,
      Math.round((available * Math.max(1, next.widths[pane])) / current),
    );
    next.widths[pane] = width;
    assigned += width;
  });
  return next;
}

function assignWidths(
  panes: WorkspaceSplitPaneId[],
  widths: Record<WorkspaceSplitPaneId, number>,
  available: number,
): void {
  if (panes.length === 0) {
    return;
  }
  const current = panes.reduce((sum, pane) => sum + Math.max(1, widths[pane]), 0);
  let assigned = 0;
  panes.forEach((pane, index) => {
    if (index === panes.length - 1) {
      widths[pane] = Math.max(MIN_EXPANDED_PX, available - assigned);
      return;
    }
    const width = Math.max(
      MIN_EXPANDED_PX,
      Math.round((available * Math.max(1, widths[pane])) / Math.max(1, current)),
    );
    widths[pane] = width;
    assigned += width;
  });
}

export function expandPane(
  layout: WorkspacePaneLayout,
  pane: WorkspaceSplitPaneId,
  containerWidth: number,
): WorkspacePaneLayout {
  if (!layout.collapsed[pane]) {
    return layout;
  }
  const next: WorkspacePaneLayout = {
    widths: { ...layout.widths },
    collapsed: { ...layout.collapsed, [pane]: false },
  };
  const target = Math.max(MIN_EXPANDED_PX, next.widths[pane] || MIN_EXPANDED_PX);
  const others = WORKSPACE_SPLIT_PANES.filter(
    (id) => id !== pane && !next.collapsed[id],
  );
  const rails = WORKSPACE_SPLIT_PANES.filter((id) => next.collapsed[id]).length;
  const reserved = rails * RAIL_PX + splitterCount() * SPLITTER_PX;
  const available = Math.max(
    MIN_EXPANDED_PX * (others.length + 1),
    containerWidth - reserved,
  );
  const othersMin = others.length * MIN_EXPANDED_PX;
  next.widths[pane] = Math.min(
    target,
    Math.max(MIN_EXPANDED_PX, available - othersMin),
  );
  if (others.length > 0) {
    assignWidths(others, next.widths, available - next.widths[pane]);
  }
  return next;
}

/** A splitter is locked while either adjacent pane is collapsed. */
export function isSplitterDisabled(
  layout: WorkspacePaneLayout,
  splitterIndex: number,
): boolean {
  const leftId = WORKSPACE_SPLIT_PANES[splitterIndex];
  const rightId = WORKSPACE_SPLIT_PANES[splitterIndex + 1];
  return !leftId || !rightId || layout.collapsed[leftId] || layout.collapsed[rightId];
}

/**
 * Applies a drag of `deltaPx` relative to `layout`. Pointer drags must pass the
 * layout at drag start and the total distance moved, so movement past
 * MIN_EXPANDED_PX accumulates until it reaches COLLAPSE_THRESHOLD_PX.
 */
export function applySplitterDrag(
  layout: WorkspacePaneLayout,
  splitterIndex: number,
  deltaPx: number,
  containerWidth: number,
): WorkspacePaneLayout {
  if (deltaPx === 0 || isSplitterDisabled(layout, splitterIndex)) {
    return layout;
  }
  const leftId = WORKSPACE_SPLIT_PANES[splitterIndex];
  const rightId = WORKSPACE_SPLIT_PANES[splitterIndex + 1];

  const next: WorkspacePaneLayout = {
    widths: { ...layout.widths },
    collapsed: { ...layout.collapsed },
  };

  const [growId, shrinkId] = deltaPx > 0 ? [leftId, rightId] : [rightId, leftId];
  const total = layout.widths[leftId] + layout.widths[rightId];
  const shrunk = layout.widths[shrinkId] - Math.abs(deltaPx);

  if (shrunk < COLLAPSE_THRESHOLD_PX) {
    next.collapsed[shrinkId] = true;
    next.widths[shrinkId] = Math.max(MIN_EXPANDED_PX, layout.widths[shrinkId]);
    next.widths[growId] = total - RAIL_PX;
  } else {
    next.widths[shrinkId] = Math.max(MIN_EXPANDED_PX, Math.round(shrunk));
    next.widths[growId] = total - next.widths[shrinkId];
  }

  return fitLayoutToWidth(next, containerWidth);
}

/** Keyboard steps are discrete, so shrinking a pane already at minimum width collapses it. */
export function applySplitterStep(
  layout: WorkspacePaneLayout,
  splitterIndex: number,
  deltaPx: number,
  containerWidth: number,
): WorkspacePaneLayout {
  if (isSplitterDisabled(layout, splitterIndex)) {
    return layout;
  }
  const shrinkId = WORKSPACE_SPLIT_PANES[deltaPx > 0 ? splitterIndex + 1 : splitterIndex];
  const width = layout.widths[shrinkId];
  const delta =
    width <= MIN_EXPANDED_PX
      ? Math.sign(deltaPx) * (width - COLLAPSE_THRESHOLD_PX + 1)
      : deltaPx;
  return applySplitterDrag(layout, splitterIndex, delta, containerWidth);
}

export function readStoredLayout(): WorkspacePaneLayout | null {
  try {
    const raw = sessionStorage.getItem(WORKSPACE_PANES_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<WorkspacePaneLayout>;
    if (!parsed.widths || !parsed.collapsed) {
      return null;
    }
    const widths = { ...DEFAULT_WEIGHTS } as Record<WorkspaceSplitPaneId, number>;
    const collapsed = emptyCollapsed();
    for (const pane of WORKSPACE_SPLIT_PANES) {
      const width = Number(parsed.widths[pane]);
      widths[pane] = Number.isFinite(width) && width > 0 ? width : MIN_EXPANDED_PX;
      collapsed[pane] = Boolean(parsed.collapsed[pane]);
    }
    if (WORKSPACE_SPLIT_PANES.every((pane) => collapsed[pane])) {
      collapsed.library = false;
    }
    return { widths, collapsed };
  } catch {
    return null;
  }
}

export function writeStoredLayout(layout: WorkspacePaneLayout): void {
  try {
    sessionStorage.setItem(WORKSPACE_PANES_KEY, JSON.stringify(layout));
  } catch {
    /* private mode */
  }
}

export function gridTemplateColumns(layout: WorkspacePaneLayout): string {
  return WORKSPACE_SPLIT_PANES.flatMap((pane, index) => {
    const width = `${displayedWidth(layout, pane)}px`;
    return index === WORKSPACE_SPLIT_PANES.length - 1
      ? [width]
      : [width, `${SPLITTER_PX}px`];
  }).join(' ');
}
