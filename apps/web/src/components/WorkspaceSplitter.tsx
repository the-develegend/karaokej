import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

export function WorkspaceSplitter({
  index,
  disabled = false,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onKeyDown,
}: {
  index: number;
  disabled?: boolean;
  onPointerDown: (index: number, event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onKeyDown: (index: number, event: ReactKeyboardEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      className={`workspace-splitter${disabled ? ' is-disabled' : ''}`}
      role="separator"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      aria-orientation="vertical"
      aria-label="Resize panes"
      onPointerDown={disabled ? undefined : (event) => onPointerDown(index, event)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={disabled ? undefined : (event) => onKeyDown(index, event)}
    />
  );
}
