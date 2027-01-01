import { describe, expect, it } from 'vitest';
import { QueueItemDto } from '@karaokej/shared';
import { canShuffleQueue } from './canShuffleQueue';

function item(id: number): QueueItemDto {
  return { id } as QueueItemDto;
}

describe('canShuffleQueue', () => {
  it('requires at least two queue items', () => {
    expect(canShuffleQueue([], null)).toBe(false);
    expect(canShuffleQueue([item(1)], null)).toBe(false);
    expect(canShuffleQueue([item(1), item(2)], null)).toBe(true);
  });

  it('requires at least two upcoming songs after the current item', () => {
    const items = [item(1), item(2), item(3), item(4)];
    expect(canShuffleQueue(items, 1)).toBe(true);
    expect(canShuffleQueue(items, 2)).toBe(true);
    expect(canShuffleQueue(items, 3)).toBe(false);
    expect(canShuffleQueue(items, 4)).toBe(false);
  });

  it('allows shuffling the whole queue when the current item is missing', () => {
    expect(canShuffleQueue([item(1), item(2)], 99)).toBe(true);
  });
});
