import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

export function WorkspaceSplitter({
  index,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onKeyDown,
}: {
  index: number;
  onPointerDown: (index: number, event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onKeyDown: (index: number, event: ReactKeyboardEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      className="workspace-splitter"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Resize panes"
      onPointerDown={(event) => onPointerDown(index, event)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={(event) => onKeyDown(index, event)}
    />
  );
}
