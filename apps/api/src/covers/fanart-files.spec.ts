import { describe, expect, it } from 'vitest';
import { pickFanartName } from './fanart-files';

describe('pickFanartName', () => {
  it('prefers fanart.jpg over fanart.png', () => {
    expect(pickFanartName(['fanart.png', 'Fanart.JPG', 'poster.jpg'])).toBe(
      'Fanart.JPG',
    );
  });

  it('accepts fanart.png when jpg is missing', () => {
    expect(pickFanartName(['cover.jpg', 'fanart.png'])).toBe('fanart.png');
  });

  it('returns null when no fanart sidecar exists', () => {
    expect(pickFanartName(['poster.jpg', 'folder.jpg'])).toBeNull();
  });
});
