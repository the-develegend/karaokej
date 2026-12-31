import { BrowserWindow, nativeImage } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

type PlaybackSnapshot = {
  status: 'idle' | 'playing' | 'paused';
  title: string | null;
  hasQueueItem: boolean;
};

type SessionMessage = {
  type?: string;
  state?: {
    playback?: {
      status?: string;
      currentQueueItemId?: number | null;
      currentTrack?: { title?: string | null; artist?: string | null } | null;
    };
  };
};

export type ThumbarController = {
  dispose: () => void;
};

function iconPath(name: string): string | null {
  const candidates = [
    join(__dirname, '..', 'build', 'thumbar', name),
    join(process.resourcesPath, 'thumbar', name),
  ];
  for (const path of candidates) {
    if (existsSync(path)) {
      return path;
    }
  }
  return null;
}

function loadIcon(name: string) {
  const path = iconPath(name);
  if (!path) {
    return nativeImage.createEmpty();
  }
  return nativeImage.createFromPath(path);
}

function trackTooltip(
  track: { title?: string | null; artist?: string | null } | null | undefined,
): string | null {
  if (!track?.title) {
    return null;
  }
  return track.artist ? `${track.artist} — ${track.title}` : track.title;
}

async function postPlayback(
  apiBaseUrl: string,
  action: 'play' | 'pause' | 'skip' | 'previous',
): Promise<void> {
  try {
    await fetch(`${apiBaseUrl}/api/playback/${action}`, { method: 'POST' });
  } catch {
    /* API may be restarting */
  }
}

function applyButtons(
  win: BrowserWindow,
  apiBaseUrl: string,
  snapshot: PlaybackSnapshot,
): void {
  if (process.platform !== 'win32' || win.isDestroyed()) {
    return;
  }

  const playing = snapshot.status === 'playing';
  const enabled = snapshot.hasQueueItem;
  const flags = enabled ? [] : (['disabled'] as Array<'disabled'>);

  win.setThumbarButtons([
    {
      tooltip: 'Previous',
      icon: loadIcon('previous.png'),
      flags,
      click: () => {
        void postPlayback(apiBaseUrl, 'previous');
      },
    },
    {
      tooltip: playing ? 'Pause' : 'Play',
      icon: loadIcon(playing ? 'pause.png' : 'play.png'),
      flags,
      click: () => {
        void postPlayback(apiBaseUrl, playing ? 'pause' : 'play');
      },
    },
    {
      tooltip: 'Next',
      icon: loadIcon('next.png'),
      flags,
      click: () => {
        void postPlayback(apiBaseUrl, 'skip');
      },
    },
  ]);

  win.setThumbnailToolTip(snapshot.title ?? 'Karaokej');
}

function snapshotFromMessage(msg: SessionMessage): PlaybackSnapshot | null {
  if (msg.type !== 'session' || !msg.state?.playback) {
    return null;
  }
  const playback = msg.state.playback;
  const status =
    playback.status === 'playing' || playback.status === 'paused'
      ? playback.status
      : 'idle';
  return {
    status,
    title: trackTooltip(playback.currentTrack),
    hasQueueItem: playback.currentQueueItemId != null,
  };
}

/**
 * Windows taskbar thumbnail toolbar (Previous / Play-Pause / Next), kept in
 * sync with session WebSocket state. No-op on non-Windows platforms.
 */
export function attachThumbar(
  win: BrowserWindow,
  apiBaseUrl: string,
): ThumbarController {
  if (process.platform !== 'win32') {
    return { dispose: () => {} };
  }

  let disposed = false;
  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let last: PlaybackSnapshot = {
    status: 'idle',
    title: null,
    hasQueueItem: false,
  };

  applyButtons(win, apiBaseUrl, last);

  const clearRetry = () => {
    if (retryTimer != null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const connect = () => {
    if (disposed) {
      return;
    }
    clearRetry();
    try {
      const url = new URL(apiBaseUrl);
      const ws = new WebSocket(`ws://${url.host}/ws`);
      socket = ws;
      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as SessionMessage;
          const next = snapshotFromMessage(msg);
          if (!next) {
            return;
          }
          const changed =
            next.status !== last.status ||
            next.title !== last.title ||
            next.hasQueueItem !== last.hasQueueItem;
          last = next;
          if (changed) {
            applyButtons(win, apiBaseUrl, last);
          }
        } catch {
          /* ignore malformed payloads */
        }
      });
      ws.addEventListener('close', () => {
        if (disposed) {
          return;
        }
        socket = null;
        retryTimer = setTimeout(connect, 1500);
      });
      ws.addEventListener('error', () => {
        ws.close();
      });
    } catch {
      retryTimer = setTimeout(connect, 1500);
    }
  };

  connect();

  return {
    dispose: () => {
      disposed = true;
      clearRetry();
      try {
        socket?.close();
      } catch {
        /* ignore */
      }
      socket = null;
      if (!win.isDestroyed()) {
        win.setThumbarButtons([]);
        win.setThumbnailToolTip('');
      }
    },
  };
}
