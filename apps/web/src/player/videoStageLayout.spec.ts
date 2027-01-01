import { describe, expect, it } from 'vitest';
import {
  VIDEO_STAGE_MIN_WIDTH_PX,
  fitVideoStageLayout,
  parseVideoStageLayout,
  resizeVideoStageLayout,
  type VideoStageMetrics,
} from './videoStageLayout';

const metrics: VideoStageMetrics = {
  bounds: { left: 0, top: 0, right: 1600, bottom: 900 },
  aspect: 2,
  chromeHeight: 40,
};

describe('fitVideoStageLayout', () => {
  it('leaves a layout that already fits alone', () => {
    const layout = { left: 100, top: 80, width: 600 };
    expect(fitVideoStageLayout(layout, metrics)).toEqual(layout);
  });

  it('pulls the player back inside every edge', () => {
    expect(fitVideoStageLayout({ left: -50, top: -20, width: 600 }, metrics)).toEqual({
      left: 0,
      top: 0,
      width: 600,
    });
    expect(fitVideoStageLayout({ left: 5000, top: 5000, width: 600 }, metrics)).toEqual({
      left: 1000,
      top: 560,
      width: 600,
    });
  });

  it('shrinks until the picture and toolbar both fit', () => {
    const short = { ...metrics, bounds: { ...metrics.bounds, bottom: 440 } };
    expect(fitVideoStageLayout({ left: 0, top: 0, width: 1600 }, short).width).toBe(800);
  });

  it('goes below the minimum width only when the window is smaller', () => {
    expect(fitVideoStageLayout({ left: 0, top: 0, width: 10 }, metrics).width).toBe(
      VIDEO_STAGE_MIN_WIDTH_PX,
    );
    const tiny = { ...metrics, bounds: { ...metrics.bounds, right: 200 } };
    expect(fitVideoStageLayout({ left: 0, top: 0, width: 600 }, tiny).width).toBe(200);
  });
});

describe('resizeVideoStageLayout', () => {
  const start = { left: 400, top: 200, width: 600 };

  it('follows the pointer along the diagonal and keeps the opposite corner fixed', () => {
    const se = resizeVideoStageLayout(start, 'se', 200, 100, metrics);
    expect(se.width).toBeCloseTo(800);
    expect(se.left).toBe(400);
    expect(se.top).toBe(200);

    const nw = resizeVideoStageLayout(start, 'nw', -200, -100, metrics);
    expect(nw.width).toBeCloseTo(800);
    expect(nw.left + nw.width).toBeCloseTo(1000);
    expect(nw.top + nw.width / metrics.aspect).toBeCloseTo(500);
  });

  it('stops at the window edge without moving the fixed corner', () => {
    const nw = resizeVideoStageLayout(start, 'nw', -5000, -2500, metrics);
    expect(nw.left).toBeCloseTo(0);
    expect(nw.left + nw.width).toBeCloseTo(1000);
    expect(nw.top + nw.width / metrics.aspect).toBeCloseTo(500);

    const se = resizeVideoStageLayout(start, 'se', 5000, 2500, metrics);
    expect(se.left).toBe(400);
    expect(se.top).toBe(200);
    expect(se.left + se.width).toBeLessThanOrEqual(1600);
  });

  it('stops at the minimum width', () => {
    const ne = resizeVideoStageLayout(start, 'ne', -5000, 2500, metrics);
    expect(ne.width).toBe(VIDEO_STAGE_MIN_WIDTH_PX);
    expect(ne.left).toBe(400);
    expect(ne.top + ne.width / metrics.aspect).toBeCloseTo(500);
  });
});

describe('parseVideoStageLayout', () => {
  it('reads a saved layout', () => {
    expect(parseVideoStageLayout('{"left":1,"top":2,"width":300}')).toEqual({
      left: 1,
      top: 2,
      width: 300,
    });
  });

  it('ignores missing or broken data', () => {
    for (const raw of [null, '', '{nope', 'null', '{"left":1}', '{"left":1,"top":2,"width":0}']) {
      expect(parseVideoStageLayout(raw)).toBeNull();
    }
  });
});
