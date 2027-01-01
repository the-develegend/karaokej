import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  applySplitterDrag,
  applySplitterStep,
  defaultLayout,
  expandPane,
  fitLayoutToWidth,
  gridTemplateColumns,
  isSplitterDisabled,
  readStoredLayout,
  writeStoredLayout,
  type WorkspacePaneLayout,
  type WorkspaceSplitPaneId,
} from './paneLayout';

const SPLIT_QUERY = '(min-width: 1101px)';

export function useWorkspaceSplit(containerRef: RefObject<HTMLElement | null>) {
  const [enabled, setEnabled] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(SPLIT_QUERY).matches : false,
  );
  const [layout, setLayout] = useState<WorkspacePaneLayout>(() =>
    defaultLayout(typeof window !== 'undefined' ? window.innerWidth : 1400),
  );
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const dragRef = useRef<{
    splitterIndex: number;
    startX: number;
    startLayout: WorkspacePaneLayout;
  } | null>(null);
  const stopDragRef = useRef<(() => void) | null>(null);

  const containerWidth = useCallback(() => {
    return containerRef.current?.clientWidth || window.innerWidth;
  }, [containerRef]);

  useEffect(() => {
    const mq = window.matchMedia(SPLIT_QUERY);
    const onChange = () => setEnabled(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const stored = readStoredLayout();
    const width = containerWidth();
    setLayout(fitLayoutToWidth(stored ?? defaultLayout(width), width));
  }, [containerWidth]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const node = containerRef.current;
    if (!node) {
      return;
    }
    const observer = new ResizeObserver(() => {
      setLayout((current) => fitLayoutToWidth(current, node.clientWidth));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [containerRef, enabled]);

  const persist = useCallback((next: WorkspacePaneLayout) => {
    writeStoredLayout(next);
  }, []);

  const finishDrag = useCallback(() => {
    if (!dragRef.current) {
      return;
    }
    dragRef.current = null;
    stopDragRef.current?.();
    stopDragRef.current = null;
    persist(layoutRef.current);
  }, [persist]);

  const onSplitterPointerDown = useCallback(
    (splitterIndex: number, event: ReactPointerEvent<HTMLDivElement>) => {
      if (!enabled || event.button !== 0 || isSplitterDisabled(layoutRef.current, splitterIndex)) {
        return;
      }
      event.preventDefault();
      finishDrag();
      dragRef.current = {
        splitterIndex,
        startX: event.clientX,
        startLayout: layoutRef.current,
      };
      const onMove = (moveEvent: PointerEvent) => {
        const drag = dragRef.current;
        if (!drag) {
          return;
        }
        if (moveEvent.buttons === 0) {
          finishDrag();
          return;
        }
        const delta = moveEvent.clientX - drag.startX;
        const next = applySplitterDrag(
          drag.startLayout,
          drag.splitterIndex,
          delta,
          containerWidth(),
        );
        layoutRef.current = next;
        persist(next);
        setLayout(next);
        if (isSplitterDisabled(next, drag.splitterIndex)) {
          finishDrag();
        }
      };
      const onUp = () => finishDrag();
      const onVisibility = () => {
        if (document.visibilityState !== 'visible') {
          finishDrag();
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onUp, true);
      window.addEventListener('blur', onUp);
      document.addEventListener('visibilitychange', onVisibility);
      stopDragRef.current = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        window.removeEventListener('blur', onUp);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    },
    [containerWidth, enabled, finishDrag],
  );

  const onSplitterPointerMove = useCallback((_event: ReactPointerEvent<HTMLDivElement>) => {
    /* Window listeners handle move while dragging. */
  }, []);

  const onSplitterPointerUp = useCallback((_event: ReactPointerEvent<HTMLDivElement>) => {
    finishDrag();
  }, [finishDrag]);

  const onSplitterKeyDown = useCallback(
    (splitterIndex: number, event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (!enabled || isSplitterDisabled(layoutRef.current, splitterIndex)) {
        return;
      }
      const step = event.shiftKey ? 48 : 16;
      const delta =
        event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
      if (delta === 0) {
        return;
      }
      event.preventDefault();
      const next = applySplitterStep(
        layoutRef.current,
        splitterIndex,
        delta,
        containerWidth(),
      );
      layoutRef.current = next;
      persist(next);
      setLayout(next);
    },
    [containerWidth, enabled, persist],
  );

  const expand = useCallback(
    (pane: WorkspaceSplitPaneId) => {
      finishDrag();
      const next = expandPane(layoutRef.current, pane, containerWidth());
      layoutRef.current = next;
      persist(next);
      setLayout(next);
    },
    [containerWidth, finishDrag, persist],
  );

  const resetView = useCallback(() => {
    finishDrag();
    const next = defaultLayout(containerWidth());
    layoutRef.current = next;
    persist(next);
    setLayout(next);
  }, [containerWidth, finishDrag, persist]);

  useEffect(() => {
    return () => {
      stopDragRef.current?.();
      dragRef.current = null;
    };
  }, []);

  return {
    enabled,
    layout,
    columns: enabled ? gridTemplateColumns(layout) : undefined,
    isSplitterDisabled: (index: number) => isSplitterDisabled(layout, index),
    onSplitterPointerDown,
    onSplitterPointerMove,
    onSplitterPointerUp,
    onSplitterKeyDown,
    expand,
    resetView,
  };
}
