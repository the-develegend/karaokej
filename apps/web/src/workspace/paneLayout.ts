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

export function applySplitterDrag(
  layout: WorkspacePaneLayout,
  splitterIndex: number,
  deltaPx: number,
  containerWidth: number,
): WorkspacePaneLayout {
  const leftId = WORKSPACE_SPLIT_PANES[splitterIndex];
  const rightId = WORKSPACE_SPLIT_PANES[splitterIndex + 1];
  if (!leftId || !rightId || deltaPx === 0) {
    return layout;
  }

  const next: WorkspacePaneLayout = {
    widths: { ...layout.widths },
    collapsed: { ...layout.collapsed },
  };

  const leftDisplayed = displayedWidth(next, leftId);
  const rightDisplayed = displayedWidth(next, rightId);
  let nextLeft = leftDisplayed + deltaPx;
  let nextRight = rightDisplayed - deltaPx;

  if (next.collapsed[leftId] && nextLeft >= COLLAPSE_THRESHOLD_PX) {
    next.collapsed[leftId] = false;
    next.widths[leftId] = Math.max(MIN_EXPANDED_PX, next.widths[leftId] || MIN_EXPANDED_PX);
    nextLeft = next.widths[leftId];
    nextRight = leftDisplayed + rightDisplayed - nextLeft;
  }
  if (next.collapsed[rightId] && nextRight >= COLLAPSE_THRESHOLD_PX) {
    next.collapsed[rightId] = false;
    next.widths[rightId] = Math.max(MIN_EXPANDED_PX, next.widths[rightId] || MIN_EXPANDED_PX);
    nextRight = next.widths[rightId];
    nextLeft = leftDisplayed + rightDisplayed - nextRight;
  }

  if (!next.collapsed[leftId] && nextLeft < COLLAPSE_THRESHOLD_PX) {
    if (expandedCount(next) > 1) {
      next.collapsed[leftId] = true;
      next.widths[leftId] = Math.max(MIN_EXPANDED_PX, layout.widths[leftId]);
      nextLeft = RAIL_PX;
      nextRight = leftDisplayed + rightDisplayed - nextLeft;
    } else {
      nextLeft = MIN_EXPANDED_PX;
      nextRight = leftDisplayed + rightDisplayed - nextLeft;
    }
  }
  if (!next.collapsed[rightId] && nextRight < COLLAPSE_THRESHOLD_PX) {
    if (expandedCount(next) > 1) {
      next.collapsed[rightId] = true;
      next.widths[rightId] = Math.max(MIN_EXPANDED_PX, layout.widths[rightId]);
      nextRight = RAIL_PX;
      nextLeft = leftDisplayed + rightDisplayed - nextRight;
    } else {
      nextRight = MIN_EXPANDED_PX;
      nextLeft = leftDisplayed + rightDisplayed - nextLeft;
    }
  }

  if (!next.collapsed[leftId]) {
    next.widths[leftId] = Math.max(MIN_EXPANDED_PX, Math.round(nextLeft));
  }
  if (!next.collapsed[rightId]) {
    next.widths[rightId] = Math.max(MIN_EXPANDED_PX, Math.round(nextRight));
  }

  return fitLayoutToWidth(next, containerWidth);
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
