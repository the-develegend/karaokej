import { QueueItemDto } from '@karaokej/shared';

export function canShuffleQueue(
  items: QueueItemDto[],
  currentQueueItemId: number | null,
): boolean {
  if (items.length < 2) {
    return false;
  }
  if (!currentQueueItemId) {
    return true;
  }
  const currentIndex = items.findIndex((item) => item.id === currentQueueItemId);
  if (currentIndex < 0) {
    return true;
  }
  return items.length - currentIndex - 1 >= 2;
}
