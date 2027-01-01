import type { ReactNode } from 'react';
import { PANE_LABELS, type WorkspaceSplitPaneId } from '../workspace/paneLayout';

export function WorkspacePaneSlot({
  pane,
  splitEnabled,
  collapsed,
  onExpand,
  children,
}: {
  pane: WorkspaceSplitPaneId;
  splitEnabled: boolean;
  collapsed: boolean;
  onExpand: (pane: WorkspaceSplitPaneId) => void;
  children: ReactNode;
}) {
  if (!splitEnabled) {
    return <>{children}</>;
  }
  if (collapsed) {
    const label = PANE_LABELS[pane];
    return (
      <button
        type="button"
        className="workspace-pane-rail"
        aria-label={`Expand ${label}`}
        onClick={() => onExpand(pane)}
      >
        <span>{label}</span>
      </button>
    );
  }
  return <div className="workspace-pane-slot">{children}</div>;
}
