export interface PlaybackClockSnapshot {
  positionMs: number;
  liveAudioDurationMs: number;
}

type Listener = () => void;

export function createPlaybackClockStore() {
  let snapshot: PlaybackClockSnapshot = {
    positionMs: 0,
    liveAudioDurationMs: 0,
  };
  const listeners = new Set<Listener>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot(): PlaybackClockSnapshot {
      return snapshot;
    },
    setPosition(positionMs: number) {
      if (snapshot.positionMs === positionMs) {
        return;
      }
      snapshot = { ...snapshot, positionMs };
      emit();
    },
    setDuration(liveAudioDurationMs: number) {
      if (snapshot.liveAudioDurationMs === liveAudioDurationMs) {
        return;
      }
      snapshot = { ...snapshot, liveAudioDurationMs };
      emit();
    },
    setClock(next: PlaybackClockSnapshot) {
      if (
        snapshot.positionMs === next.positionMs &&
        snapshot.liveAudioDurationMs === next.liveAudioDurationMs
      ) {
        return;
      }
      snapshot = next;
      emit();
    },
  };
}

export type PlaybackClockStore = ReturnType<typeof createPlaybackClockStore>;
