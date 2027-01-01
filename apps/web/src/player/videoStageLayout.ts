export const VIDEO_STAGE_LAYOUT_KEY = 'karaokej.videoStage';
export const VIDEO_STAGE_MIN_WIDTH_PX = 320;
export const VIDEO_STAGE_DEFAULT_ASPECT = 16 / 9;

/** Top-left corner and width of the floating player, in viewport pixels. */
export interface VideoStageLayout {
  left: number;
  top: number;
  width: number;
}

export interface VideoStageBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface VideoStageMetrics {
  bounds: VideoStageBounds;
  /** Width divided by height of the video picture. */
  aspect: number;
  /** Height of everything below the picture (gap and toolbar). */
  chromeHeight: number;
}

export type VideoStageCorner = 'nw' | 'ne' | 'sw' | 'se';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampWidth(width: number, maxWidth: number): number {
  const max = Math.max(1, maxWidth);
  return clamp(width, Math.min(VIDEO_STAGE_MIN_WIDTH_PX, max), max);
}

/** Shrink and shift a layout so the whole player stays inside the bounds. */
export function fitVideoStageLayout(
  layout: VideoStageLayout,
  { bounds, aspect, chromeHeight }: VideoStageMetrics,
): VideoStageLayout {
  const width = clampWidth(
    layout.width,
    Math.min(
      bounds.right - bounds.left,
      (bounds.bottom - bounds.top - chromeHeight) * aspect,
    ),
  );
  const height = width / aspect + chromeHeight;
  return {
    left: clamp(layout.left, bounds.left, Math.max(bounds.left, bounds.right - width)),
    top: clamp(layout.top, bounds.top, Math.max(bounds.top, bounds.bottom - height)),
    width,
  };
}

/** Resize from one corner with the aspect ratio locked and the opposite corner fixed. */
export function resizeVideoStageLayout(
  start: VideoStageLayout,
  corner: VideoStageCorner,
  deltaX: number,
  deltaY: number,
  metrics: VideoStageMetrics,
): VideoStageLayout {
  const { bounds, aspect, chromeHeight } = metrics;
  const fromLeft = corner === 'nw' || corner === 'sw';
  const fromTop = corner === 'nw' || corner === 'ne';
  const right = start.left + start.width;
  const bottom = start.top + start.width / aspect;
  // Project the pointer movement onto the picture's diagonal.
  const growth =
    (aspect * ((fromLeft ? -deltaX : deltaX) * aspect + (fromTop ? -deltaY : deltaY))) /
    (aspect * aspect + 1);
  const roomX = fromLeft ? right - bounds.left : bounds.right - start.left;
  const roomY = fromTop
    ? bottom - bounds.top
    : bounds.bottom - chromeHeight - start.top;
  const width = clampWidth(start.width + growth, Math.min(roomX, roomY * aspect));
  return fitVideoStageLayout(
    {
      left: fromLeft ? right - width : start.left,
      top: fromTop ? bottom - width / aspect : start.top,
      width,
    },
    metrics,
  );
}

export function parseVideoStageLayout(raw: string | null): VideoStageLayout | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<VideoStageLayout> | null;
    const { left, top, width } = parsed ?? {};
    if (
      typeof left !== 'number' ||
      typeof top !== 'number' ||
      typeof width !== 'number' ||
      ![left, top, width].every(Number.isFinite) ||
      width <= 0
    ) {
      return null;
    }
    return { left, top, width };
  } catch {
    return null;
  }
}

export function readVideoStageLayout(): VideoStageLayout | null {
  try {
    return parseVideoStageLayout(localStorage.getItem(VIDEO_STAGE_LAYOUT_KEY));
  } catch {
    return null;
  }
}

export function writeVideoStageLayout(layout: VideoStageLayout | null): void {
  try {
    if (layout) {
      localStorage.setItem(VIDEO_STAGE_LAYOUT_KEY, JSON.stringify(layout));
    } else {
      localStorage.removeItem(VIDEO_STAGE_LAYOUT_KEY);
    }
  } catch {
    /* quota / private mode */
  }
}
