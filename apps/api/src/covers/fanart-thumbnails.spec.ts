import { describe, expect, it } from 'vitest';
import { buildFanartScaleFilter } from './fanart-thumbnails';

describe('buildFanartScaleFilter', () => {
  it('keeps aspect ratio and does not crop', () => {
    expect(buildFanartScaleFilter(640)).toBe(
      'scale=640:640:force_original_aspect_ratio=decrease:flags=lanczos',
    );
  });
});
