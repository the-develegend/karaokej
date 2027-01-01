import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { useLocation } from 'react-router-dom';
import {
  VIDEO_STAGE_DEFAULT_ASPECT,
  fitVideoStageLayout,
  readVideoStageLayout,
  resizeVideoStageLayout,
  writeVideoStageLayout,
  type VideoStageCorner,
  type VideoStageLayout,
  type VideoStageMetrics,
} from './videoStageLayout';

/** Narrower windows keep the fixed player. */
const FLOATING_QUERY = '(min-width: 901px)';
const EDGE_GAP_PX = 8;
/** Movement before a press counts as a drag, so clicks and double clicks still work. */
const DRAG_THRESHOLD_PX = 4;
/** Holding still this long also counts as a drag, so releasing is not a click. */
const DRAG_HOLD_MS = 400;
const KEY_STEP_PX = 16;

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

interface Gesture {
  pointerId: number;
  corner: VideoStageCorner | null;
  startX: number;
  startY: number;
  start: VideoStageLayout;
  metrics: VideoStageMetrics;
  active: boolean;
}

function measureMetrics(
  stage: HTMLElement,
  frame: HTMLElement,
  aspect: number,
): VideoStageMetrics {
  let bottom = window.innerHeight;
  const bar = document.querySelector('.player-bar')?.getBoundingClientRect();
  // Leave the playback controls reachable, unless the bar is scrolled out of view.
  if (bar && bar.top > window.innerHeight / 2) {
    bottom = Math.min(bottom, bar.top);
  }
  return {
    bounds: {
      left: EDGE_GAP_PX,
      top: EDGE_GAP_PX,
      right: document.documentElement.clientWidth - EDGE_GAP_PX,
      bottom: bottom - EDGE_GAP_PX,
    },
    aspect,
    chromeHeight: Math.max(0, stage.offsetHeight - frame.offsetHeight),
  };
}

function sameMetrics(a: VideoStageMetrics | null, b: VideoStageMetrics): boolean {
  return (
    a != null &&
    a.aspect === b.aspect &&
    a.chromeHeight === b.chromeHeight &&
    a.bounds.right === b.bounds.right &&
    a.bounds.bottom === b.bounds.bottom
  );
}

/** Lets the floating movie player be moved and resized, and remembers where it was put. */
export function useVideoStageLayout({
  stageRef,
  frameRef,
  videoRef,
  hidden,
  fullscreen,
}: {
  stageRef: RefObject<HTMLDivElement | null>;
  frameRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  hidden: boolean;
  fullscreen: boolean;
}) {
  const { pathname } = useLocation();
  const [wide, setWide] = useState(() => window.matchMedia(FLOATING_QUERY).matches);
  // What the user chose. It is fitted to the window only for display, so a
  // temporarily small window does not overwrite it.
  const [preferred, setPreferred] = useState(readVideoStageLayout);
  const [aspect, setAspect] = useState(VIDEO_STAGE_DEFAULT_ASPECT);
  const [metrics, setMetrics] = useState<VideoStageMetrics | null>(null);
  const [dragging, setDragging] = useState(false);
  const gestureRef = useRef<Gesture | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const lastPressWasDragRef = useRef(false);
  const latestRef = useRef(preferred);
  const enabled = wide && !fullscreen;

  useEffect(() => {
    const query = window.matchMedia(FLOATING_QUERY);
    const onChange = () => setWide(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    // Every seek in a converted movie reloads the element and briefly clears its
    // size. Keeping the last known ratio stops the player from jumping.
    const onSize = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setAspect(video.videoWidth / video.videoHeight);
      }
    };
    onSize();
    video.addEventListener('loadedmetadata', onSize);
    video.addEventListener('resize', onSize);
    return () => {
      video.removeEventListener('loadedmetadata', onSize);
      video.removeEventListener('resize', onSize);
    };
  }, [videoRef]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const frame = frameRef.current;
    if (!stage || !frame || hidden || !enabled) {
      return;
    }
    const update = () => {
      const next = measureMetrics(stage, frame, aspect);
      setMetrics((current) => (sameMetrics(current, next) ? current : next));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    const bar = document.querySelector('.player-bar');
    if (bar) {
      observer.observe(bar);
    }
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [aspect, enabled, frameRef, hidden, pathname, stageRef]);

  /** Current on-screen layout, also when the player still has its default position. */
  const snapshot = useCallback(() => {
    const stage = stageRef.current;
    const frame = frameRef.current;
    if (!stage || !frame) {
      return null;
    }
    const current = measureMetrics(stage, frame, aspect);
    const rect = frame.getBoundingClientRect();
    // The default layout can letterbox the picture, so start from its visible width.
    const width = Math.min(rect.width, rect.height * aspect);
    return {
      metrics: current,
      layout: fitVideoStageLayout(
        { left: rect.left + (rect.width - width) / 2, top: rect.top, width },
        current,
      ),
    };
  }, [aspect, frameRef, stageRef]);

  const apply = useCallback((next: VideoStageLayout | null) => {
    latestRef.current = next;
    setPreferred(next);
  }, []);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current != null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHoldTimer, [clearHoldTimer]);

  const activate = (gesture: Gesture) => {
    clearHoldTimer();
    gesture.active = true;
    lastPressWasDragRef.current = true;
    setDragging(true);
  };

  const finishGesture = useCallback(() => {
    clearHoldTimer();
    const gesture = gestureRef.current;
    gestureRef.current = null;
    setDragging(false);
    if (gesture?.active) {
      writeVideoStageLayout(latestRef.current);
    }
  }, [clearHoldTimer]);

  const beginGesture = (
    event: ReactPointerEvent<HTMLElement>,
    corner: VideoStageCorner | null,
  ) => {
    lastPressWasDragRef.current = false;
    if (!enabled || event.button !== 0 || gestureRef.current) {
      return;
    }
    const current = snapshot();
    if (!current) {
      return;
    }
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const gesture: Gesture = {
      pointerId: event.pointerId,
      corner,
      startX: event.clientX,
      startY: event.clientY,
      start: current.layout,
      metrics: current.metrics,
      active: false,
    };
    gestureRef.current = gesture;
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      if (gestureRef.current === gesture) {
        activate(gesture);
      }
    }, DRAG_HOLD_MS);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) {
      return;
    }
    if (event.buttons === 0) {
      // The release was missed, so do not keep following the pointer.
      finishGesture();
      return;
    }
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.active) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
        return;
      }
      activate(gesture);
    }
    apply(
      gesture.corner
        ? resizeVideoStageLayout(gesture.start, gesture.corner, dx, dy, gesture.metrics)
        : fitVideoStageLayout(
            {
              ...gesture.start,
              left: gesture.start.left + dx,
              top: gesture.start.top + dy,
            },
            gesture.metrics,
          ),
    );
  };

  const gestureProps = (corner: VideoStageCorner | null) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => beginGesture(event, corner),
    onPointerMove,
    onPointerUp: finishGesture,
    onPointerCancel: finishGesture,
    onLostPointerCapture: finishGesture,
  });

  /** Arrow keys move the player, Shift + arrow keys resize it. */
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const arrow = ARROWS[event.key];
    const current = enabled && arrow ? snapshot() : null;
    if (!arrow || !current) {
      return;
    }
    event.preventDefault();
    const [x, y] = arrow;
    const { layout, metrics: currentMetrics } = current;
    const next = event.shiftKey
      ? { ...layout, width: layout.width + (x - y) * KEY_STEP_PX }
      : { ...layout, left: layout.left + x * KEY_STEP_PX, top: layout.top + y * KEY_STEP_PX };
    const fitted = fitVideoStageLayout(next, currentMetrics);
    apply(fitted);
    writeVideoStageLayout(fitted);
  };

  const reset = () => {
    apply(null);
    writeVideoStageLayout(null);
  };

  const custom = enabled && preferred != null;
  let stageStyle: CSSProperties | undefined;
  if (custom) {
    const shown = metrics ? fitVideoStageLayout(preferred, metrics) : preferred;
    stageStyle = { left: shown.left, top: shown.top, width: shown.width };
  }

  return {
    enabled,
    custom,
    dragging,
    stageStyle,
    frameStyle: custom ? ({ aspectRatio: String(aspect) } as CSSProperties) : undefined,
    gestureProps,
    /** Whether the press that just ended moved or held the player instead of clicking it. */
    lastPressWasDrag: () => lastPressWasDragRef.current,
    onKeyDown,
    reset,
  };
}
