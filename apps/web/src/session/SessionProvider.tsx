import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  LyricsDto,
  MoviePlaybackInfoDto,
  QueueItemDto,
  SessionStateDto,
  TrackDto,
  WsServerMessage,
} from '@karaokej/shared';
import { api, emptySession, wsUrl } from '../api';
import {
  isMovieTrack,
  movieUrl,
  planSourceSwap,
  resolveAudioSrc,
} from '../audio/resolveAudioSrc';
import type { VideoPlaybackMode } from '@karaokej/shared';
import { BufferLoopPlayer } from '../audio/bufferLoopPlayer';
import { getKaraokeEngine } from '../audio/karaokeEngine';
import {
  crossfadeGains,
  incomingTrackSrc,
  nextQueueItem,
  shouldPromoteCrossfade,
  shouldStartCrossfade,
  trackRemainingMs,
  type CrossfadeState,
} from '../player/crossfade';
import { seekBarDurationLabelMs } from '../player/seekBar';
import {
  didBufferLoopWrap,
  didMediaLoopWrap,
  shouldSkipLoopRestartSeek,
  shouldUseNativeTrackLoop,
  shouldUseSampleAccurateBufferLoop,
} from '../player/loopTrack';
import { MovieVideoStage } from '../components/MovieVideoStage';
import {
  createPlaybackClockStore,
  type PlaybackClockStore,
} from './playbackClock';

const CLIENT_KEY = 'karaokej.clientId';

function randomClientId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `client-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function getClientId(): string {
  const existing = localStorage.getItem(CLIENT_KEY);
  if (existing) {
    return existing;
  }
  const id = randomClientId();
  localStorage.setItem(CLIENT_KEY, id);
  return id;
}

interface SessionContextValue {
  clientId: string;
  state: SessionStateDto;
  isPlayer: boolean;
  lyrics: LyricsDto | null;
  connected: boolean;
  moviePlayback: MoviePlaybackInfoDto | null;
  movieAudioId: string | null;
  movieSubtitleId: string | null;
  setMovieAudioId: (id: string) => void;
  setMovieSubtitleId: (id: string | null) => void;
}

interface PlaybackClockValue {
  positionMs: number;
  liveAudioDurationMs: number;
}

const SessionContext = createContext<SessionContextValue | null>(null);
const PlaybackClockStoreContext = createContext<PlaybackClockStore | null>(null);

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error('useSession must be used within SessionProvider');
  }
  return value;
}

export function usePlaybackClock(): PlaybackClockValue {
  const store = useContext(PlaybackClockStoreContext);
  if (!store) {
    throw new Error('usePlaybackClock must be used within SessionProvider');
  }
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const clientId = useMemo(getClientId, []);
  const [state, setState] = useState<SessionStateDto>(emptySession);
  const [connected, setConnected] = useState(false);
  const clockStore = useMemo(() => createPlaybackClockStore(), []);
  const setPositionMs = clockStore.setPosition;
  const setLiveAudioDurationMs = clockStore.setDuration;
  const [lyrics, setLyrics] = useState<LyricsDto | null>(null);
  const [moviePlayback, setMoviePlayback] = useState<MoviePlaybackInfoDto | null>(
    null,
  );
  const [movieAudioId, setMovieAudioIdState] = useState<string | null>(null);
  const [movieSubtitleId, setMovieSubtitleIdState] = useState<string | null>(
    null,
  );
  const movieAudioIdRef = useRef<string | null>(null);
  const movieSubtitleIdRef = useRef<string | null>(null);
  const moviePlaybackRef = useRef<MoviePlaybackInfoDto | null>(null);
  const movieStreamEpochRef = useRef(0);
  const lastMovieStreamEpochRef = useRef(0);
  const [movieStreamEpoch, setMovieStreamEpoch] = useState(0);
  const audioARef = useRef<HTMLAudioElement | null>(null);
  const audioBRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const movieModeRef = useRef<VideoPlaybackMode>('direct');
  const movieStartMsRef = useRef(0);
  const lastMoviePartRef = useRef<number | null>(null);
  const primaryIsARef = useRef(true);
  const karaokeEngineRef = useRef(getKaraokeEngine());
  const lastSeekSeq = useRef(-1);
  const lastTrackId = useRef<number | null>(null);
  const lastAppliedSrc = useRef<string | null>(null);
  const lastMediaTimeSec = useRef(0);
  const loopRestartSent = useRef(false);
  const positionRaf = useRef<number | null>(null);
  const applyingRemote = useRef(false);
  const checkpointTimer = useRef<number | null>(null);
  const crossfadeRef = useRef<CrossfadeState | null>(null);
  const pendingPromoteRef = useRef(false);
  const applyGenerationRef = useRef(0);
  const stateRef = useRef(state);
  const liveAudioDurationMsRef = useRef(0);
  const bufferLoopPlayerRef = useRef<BufferLoopPlayer | null>(null);
  const bufferLoopActiveRef = useRef(false);
  const lastBufferPositionSecRef = useRef(0);
  const [bufferLoopEpoch, setBufferLoopEpoch] = useState(0);

  stateRef.current = state;

  const isPlayer = state.playback.playerClientId === clientId;
  const currentTrack = state.playback.currentTrack;

  const setMovieAudioId = useCallback((id: string) => {
    movieAudioIdRef.current = id;
    setMovieAudioIdState(id);
    movieStreamEpochRef.current += 1;
    setMovieStreamEpoch(movieStreamEpochRef.current);
  }, []);

  const setMovieSubtitleId = useCallback((id: string | null) => {
    movieSubtitleIdRef.current = id;
    setMovieSubtitleIdState(id);
    movieStreamEpochRef.current += 1;
    setMovieStreamEpoch(movieStreamEpochRef.current);
  }, []);

  const getPrimary = useCallback((): HTMLMediaElement | null => {
    if (isMovieTrack(stateRef.current.playback.currentTrack)) {
      return videoRef.current;
    }
    return primaryIsARef.current ? audioARef.current : audioBRef.current;
  }, []);

  const getIncoming = useCallback((): HTMLAudioElement | null => {
    return primaryIsARef.current ? audioBRef.current : audioARef.current;
  }, []);

  const swapPrimaryIncoming = useCallback(() => {
    primaryIsARef.current = !primaryIsARef.current;
  }, []);

  const teardownBufferLoop = useCallback(() => {
    bufferLoopActiveRef.current = false;
    const player = bufferLoopPlayerRef.current;
    bufferLoopPlayerRef.current = null;
    player?.release();
    karaokeEngineRef.current.setExternalPlaybackOutput(null);
    const primary = primaryIsARef.current ? audioARef.current : audioBRef.current;
    if (primary) {
      primary.muted = false;
    }
  }, []);

  const clearIncomingElement = useCallback((incoming: HTMLAudioElement | null) => {
    if (!incoming) {
      return;
    }
    incoming.pause();
    incoming.removeAttribute('src');
    incoming.load();
  }, []);

  const cancelCrossfade = useCallback(() => {
    const primary = getPrimary();
    const incoming = getIncoming();
    crossfadeRef.current = null;
    pendingPromoteRef.current = false;
    clearIncomingElement(incoming);
    if (primary) {
      primary.volume = stateRef.current.playback.volume;
    }
  }, [clearIncomingElement, getIncoming, getPrimary]);

  const applyCrossfadeVolumes = useCallback(
    (remainingMs: number, overlapStartRemainingMs: number) => {
      const primary = getPrimary();
      const incoming = getIncoming();
      if (!primary || !incoming || !crossfadeRef.current?.active) {
        return;
      }
      const master = stateRef.current.playback.volume;
      const { outgoing, incoming: incomingGain } = crossfadeGains(
        remainingMs,
        overlapStartRemainingMs,
      );
      primary.volume = master * outgoing;
      incoming.volume = master * incomingGain;
    },
    [getIncoming, getPrimary],
  );

  const startCrossfade = useCallback(
    (nextItem: QueueItemDto, remainingMs: number) => {
      const primary = getPrimary();
      const incoming = getIncoming();
      if (!primary || !incoming || crossfadeRef.current?.active) {
        return;
      }

      const src = incomingTrackSrc(nextItem.track);
      incoming.src = src;
      incoming.load();

      const playIncoming = () => {
        try {
          incoming.currentTime = 0;
        } catch {
          /* not ready */
        }
        if (stateRef.current.playback.status === 'playing') {
          void incoming.play().catch(() => undefined);
        }
        applyCrossfadeVolumes(remainingMs, remainingMs);
      };

      crossfadeRef.current = {
        active: true,
        incomingTrackId: nextItem.track.id,
        incomingQueueItemId: nextItem.id,
        overlapStartRemainingMs: remainingMs,
      };

      if (incoming.readyState >= 1) {
        playIncoming();
      } else {
        incoming.addEventListener('loadedmetadata', playIncoming, { once: true });
      }
    },
    [applyCrossfadeVolumes, getIncoming, getPrimary],
  );

  const maybeUpdateCrossfade = useCallback(() => {
    const session = stateRef.current;
    if (!isPlayer || session.playback.status !== 'playing') {
      return;
    }

    const primary = getPrimary();
    if (!primary || primary.paused) {
      return;
    }

    if (isMovieTrack(session.playback.currentTrack)) {
      return;
    }

    if (session.playback.loopTrack) {
      if (crossfadeRef.current?.active) {
        cancelCrossfade();
      }
      return;
    }

    const enabledSeconds = session.settings.crossfadeSeconds;
    const trackDurationMs = session.playback.currentTrack?.durationMs ?? 0;
    const durationMs = seekBarDurationLabelMs({
      trackDurationMs,
      liveAudioDurationMs: liveAudioDurationMsRef.current,
    });
    const positionMs = primary.currentTime * 1000;
    const remainingMs = trackRemainingMs(durationMs, positionMs);
    const crossfade = crossfadeRef.current;

    if (crossfade?.active) {
      const nextStillQueued = session.queue.some(
        (item) => item.id === crossfade.incomingQueueItemId,
      );
      if (!nextStillQueued || enabledSeconds <= 0) {
        cancelCrossfade();
        return;
      }
      applyCrossfadeVolumes(remainingMs, crossfade.overlapStartRemainingMs);
      return;
    }

    const nextItem = nextQueueItem(session.queue, session.playback.currentQueueItemId);
    if (nextItem && isMovieTrack(nextItem.track)) {
      return;
    }
    if (
      shouldStartCrossfade({
        enabledSeconds,
        remainingMs,
        durationMs,
        hasNext: nextItem != null,
        alreadyFading: false,
        playing: true,
      }) &&
      nextItem
    ) {
      startCrossfade(nextItem, remainingMs);
    }
  }, [
    applyCrossfadeVolumes,
    cancelCrossfade,
    getPrimary,
    isPlayer,
    startCrossfade,
  ]);

  useEffect(() => {
    let cancelled = false;
    void api.session().then((session) => {
      if (!cancelled) {
        setState(session);
      }
    }).catch(() => {
      /* websocket will fill in */
    });

    let socket: WebSocket | null = null;
    let closed = false;
    let retry: number | null = null;

    const connect = () => {
      socket = new WebSocket(wsUrl());
      socket.addEventListener('open', () => {
        setConnected(true);
        socket?.send(JSON.stringify({ type: 'hello', clientId }));
      });
      socket.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as WsServerMessage;
          if (msg.type === 'session') {
            setState(msg.state);
          }
        } catch {
          /* ignore */
        }
      });
      socket.addEventListener('close', () => {
        setConnected(false);
        if (!closed) {
          retry = window.setTimeout(connect, 1500);
        }
      });
      socket.addEventListener('error', () => {
        socket?.close();
      });
    };

    connect();
    return () => {
      cancelled = true;
      closed = true;
      if (retry) {
        window.clearTimeout(retry);
      }
      socket?.close();
    };
  }, [clientId]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) {
      return;
    }
    const actions = {
      play: () => {
        void api.play();
      },
      pause: () => {
        void api.pause();
      },
      previoustrack: () => {
        void api.previous();
      },
      nexttrack: () => {
        void api.skip();
      },
    } as const;
    for (const [action, handler] of Object.entries(actions)) {
      try {
        navigator.mediaSession.setActionHandler(
          action as MediaSessionAction,
          handler,
        );
      } catch {
        /* unsupported action on this browser */
      }
    }
    return () => {
      for (const action of Object.keys(actions)) {
        try {
          navigator.mediaSession.setActionHandler(
            action as MediaSessionAction,
            null,
          );
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!('mediaSession' in navigator)) {
      return;
    }
    const track = state.playback.currentTrack;
    if (track) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist || undefined,
        album: track.album || undefined,
      });
    } else {
      navigator.mediaSession.metadata = null;
    }
    navigator.mediaSession.playbackState =
      state.playback.status === 'playing'
        ? 'playing'
        : state.playback.status === 'paused'
          ? 'paused'
          : 'none';
  }, [
    state.playback.currentTrack,
    state.playback.status,
  ]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--rating-gold', state.settings.ratingGold);
    root.style.setProperty('--rating-silver', state.settings.ratingSilver);
    root.style.setProperty('--rating-blue', state.settings.ratingBlue);
    root.style.setProperty('--rating-raspberry', state.settings.ratingRaspberry);
  }, [
    state.settings.ratingGold,
    state.settings.ratingSilver,
    state.settings.ratingBlue,
    state.settings.ratingRaspberry,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!currentTrack || isMovieTrack(currentTrack)) {
      setLyrics(null);
      return;
    }
    api.lyrics(currentTrack.id).then((data) => {
      if (!cancelled) {
        setLyrics(data);
      }
    }).catch(() => {
      if (!cancelled) {
        setLyrics({ available: false, lines: [] });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.lyricStatus, currentTrack?.lyricCheckedAt]);

  const showSeekTarget = useCallback(
    (targetMs: number) => {
      // A frame queued by the last timeupdate would repaint the old position.
      if (positionRaf.current != null) {
        cancelAnimationFrame(positionRaf.current);
        positionRaf.current = null;
      }
      setPositionMs(targetMs);
    },
    [setPositionMs],
  );

  const applyPlayback = useCallback(async () => {
    const generation = ++applyGenerationRef.current;
    const primary = getPrimary();
    if (!primary) {
      return;
    }

    if (!isPlayer || !currentTrack) {
      cancelCrossfade();
      primary.pause();
      videoRef.current?.pause();
      if (!isPlayer) {
        primary.removeAttribute('src');
        primary.load();
        videoRef.current?.removeAttribute('src');
        videoRef.current?.load();
        clearIncomingElement(getIncoming());
      }
      clockStore.setDuration(0);
      setPositionMs(state.playback.positionMs);
      return;
    }

    if (isMovieTrack(currentTrack)) {
      cancelCrossfade();
      audioARef.current?.pause();
      audioBRef.current?.pause();
      const video = videoRef.current;
      if (!video) {
        return;
      }
      const partIndex = state.playback.partIndex ?? 0;
      const identityChanged =
        lastTrackId.current !== currentTrack.id ||
        lastMoviePartRef.current !== partIndex;
      const streamChanged =
        lastMovieStreamEpochRef.current !== movieStreamEpochRef.current;
      let mode: VideoPlaybackMode = movieModeRef.current;
      if (identityChanged || lastAppliedSrc.current == null) {
        try {
          const info = await api.moviePlayback(currentTrack.id, partIndex);
          mode = info.mode;
          moviePlaybackRef.current = info;
          movieAudioIdRef.current = info.defaultAudioId;
          movieSubtitleIdRef.current = info.defaultSubtitleId;
          setMoviePlayback(info);
          setMovieAudioIdState(info.defaultAudioId);
          setMovieSubtitleIdState(info.defaultSubtitleId);
        } catch {
          mode = 'transcode';
        }
        if (generation !== applyGenerationRef.current) {
          return;
        }
      } else if (streamChanged) {
        try {
          const info = await api.moviePlayback(currentTrack.id, partIndex, {
            audioId: movieAudioIdRef.current,
            subtitleId: movieSubtitleIdRef.current,
          });
          mode = info.mode;
          moviePlaybackRef.current = info;
          setMoviePlayback(info);
        } catch {
          mode = 'transcode';
        }
        if (generation !== applyGenerationRef.current) {
          return;
        }
      }
      const previousMode = movieModeRef.current;
      movieModeRef.current = mode;
      const seekChanged = lastSeekSeq.current !== state.playback.seekSeq;
      const livePositionMs =
        previousMode === 'transcode'
          ? movieStartMsRef.current + video.currentTime * 1000
          : video.currentTime * 1000;
      const startMs =
        mode === 'transcode' && (identityChanged || seekChanged)
          ? state.playback.positionMs
          : mode === 'transcode' && streamChanged
            ? livePositionMs
            : movieStartMsRef.current;
      const selectedSubtitle = moviePlaybackRef.current?.subtitleStreams.find(
        (stream) => stream.id === movieSubtitleIdRef.current,
      );
      const nextSrc = movieUrl(
        currentTrack,
        partIndex,
        mode === 'transcode' ? startMs : 0,
        {
          audioId: movieAudioIdRef.current,
          subtitleId:
            selectedSubtitle?.kind === 'image'
              ? selectedSubtitle.id
              : null,
        },
      );
      const shouldReload =
        identityChanged ||
        lastAppliedSrc.current !== nextSrc ||
        (seekChanged && mode === 'transcode');
      if (shouldReload) {
        lastTrackId.current = currentTrack.id;
        lastMoviePartRef.current = partIndex;
        lastMovieStreamEpochRef.current = movieStreamEpochRef.current;
        lastAppliedSrc.current = nextSrc;
        lastSeekSeq.current = state.playback.seekSeq;
        movieStartMsRef.current = mode === 'transcode' ? startMs : 0;
        lastMediaTimeSec.current = 0;
        applyingRemote.current = true;
        video.src = nextSrc;
        video.load();
        if (mode === 'transcode') {
          showSeekTarget(startMs);
        }
      } else if (streamChanged) {
        lastMovieStreamEpochRef.current = movieStreamEpochRef.current;
      }
      const skipMovieLoopRestartSeek = shouldSkipLoopRestartSeek({
        loopTrack: state.playback.loopTrack,
        trackChanged: identityChanged,
        positionMs: state.playback.positionMs,
        currentTimeSec: video.currentTime,
        paused: video.paused,
      });
      if (
        mode !== 'transcode' &&
        (identityChanged || seekChanged || streamChanged) &&
        !skipMovieLoopRestartSeek
      ) {
        const seekTo =
          (streamChanged && !identityChanged && !seekChanged
            ? livePositionMs
            : state.playback.positionMs) / 1000;
        showSeekTarget(seekTo * 1000);
        const applySeek = () => {
          try {
            video.currentTime = seekTo;
          } catch {
            /* not ready */
          }
        };
        if (video.readyState >= 1) {
          applySeek();
        } else {
          video.addEventListener('loadedmetadata', applySeek, { once: true });
        }
      }
      lastSeekSeq.current = state.playback.seekSeq;
      video.volume = state.playback.volume;
      const nativeLoop = shouldUseNativeTrackLoop({
        loopTrack: state.playback.loopTrack,
        mediaKind: currentTrack.mediaKind,
        partCount: currentTrack.partCount,
        playbackMode: mode,
      });
      video.loop = nativeLoop;
      video.preload = nativeLoop ? 'auto' : 'metadata';
      const finishMovieApply = () => {
        applyingRemote.current = false;
      };
      if (shouldReload) {
        video.addEventListener('loadeddata', finishMovieApply, { once: true });
        video.addEventListener('error', finishMovieApply, { once: true });
      } else {
        finishMovieApply();
      }
      if (state.playback.status === 'playing') {
        try {
          await video.play();
        } catch {
          /* autoplay may be blocked until a click */
        }
      } else {
        video.pause();
      }
      setPositionMs(
        (mode === 'transcode' ? movieStartMsRef.current : 0) +
          video.currentTime * 1000,
      );
      return;
    }

    videoRef.current?.pause();

    const trackChanged = lastTrackId.current !== currentTrack.id;
    const seekChanged = lastSeekSeq.current !== state.playback.seekSeq;
    const promote =
      pendingPromoteRef.current &&
      shouldPromoteCrossfade({
        crossfade: crossfadeRef.current,
        trackChanged,
        currentTrackId: currentTrack.id,
      });

    if (promote) {
      pendingPromoteRef.current = false;
      swapPrimaryIncoming();
      const newPrimary = getPrimary();
      const newIncoming = getIncoming();
      if (!newPrimary) {
        return;
      }

      clearIncomingElement(newIncoming);
      crossfadeRef.current = null;
      if (newPrimary instanceof HTMLAudioElement) {
        karaokeEngineRef.current.bind(newPrimary);
      }

      lastTrackId.current = currentTrack.id;
      lastAppliedSrc.current = resolveAudioSrc(currentTrack, state.karaoke);
      lastSeekSeq.current = state.playback.seekSeq;
      applyingRemote.current = false;

      const promotedDurationMs =
        Number.isFinite(newPrimary.duration) && newPrimary.duration > 0
          ? Math.round(newPrimary.duration * 1000)
          : 0;
      liveAudioDurationMsRef.current = promotedDurationMs;
      newPrimary.volume = state.playback.volume;
      setLiveAudioDurationMs(promotedDurationMs);
      setPositionMs(newPrimary.currentTime * 1000);

      if (generation !== applyGenerationRef.current) {
        return;
      }
      if (state.playback.status === 'playing' && newPrimary.paused) {
        try {
          await newPrimary.play();
        } catch {
          /* autoplay may be blocked until a click */
        }
      } else if (state.playback.status !== 'playing') {
        newPrimary.pause();
      }
      return;
    }

    if (crossfadeRef.current?.active && (seekChanged || trackChanged)) {
      cancelCrossfade();
    }

    const nextSrc = resolveAudioSrc(currentTrack, state.karaoke);
    const swapPlan = planSourceSwap({
      currentSrc: lastAppliedSrc.current ?? '',
      nextSrc,
      currentTime: primary.currentTime,
      paused: primary.paused,
    });

    const sourceChanging = trackChanged || swapPlan.shouldSwap;
    if (sourceChanging) {
      lastTrackId.current = currentTrack.id;
      lastAppliedSrc.current = nextSrc;
      applyingRemote.current = true;
      lastMediaTimeSec.current = 0;
      if (trackChanged) {
        liveAudioDurationMsRef.current = 0;
        setLiveAudioDurationMs(0);
      }
      primary.src = nextSrc;
      primary.load();
    }

    if (trackChanged || seekChanged) {
      lastSeekSeq.current = state.playback.seekSeq;
      applyingRemote.current = true;
      showSeekTarget(state.playback.positionMs);
    }

    const needsSeek = trackChanged || seekChanged;
    const restoreTo =
      !trackChanged && swapPlan.shouldSwap ? swapPlan.restoreTo : null;
    const skipLoopRestartSeek = shouldSkipLoopRestartSeek({
      loopTrack: state.playback.loopTrack,
      trackChanged,
      positionMs: state.playback.positionMs,
      currentTimeSec: primary.currentTime,
      paused: primary.paused,
    });
    const seekTargetSec = skipLoopRestartSeek
      ? null
      : needsSeek
        ? state.playback.positionMs / 1000
        : restoreTo;

    if (primary.readyState < 1 && (sourceChanging || needsSeek) && !skipLoopRestartSeek) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          primary.removeEventListener('loadedmetadata', finish);
          primary.removeEventListener('error', finish);
          resolve();
        };
        primary.addEventListener('loadedmetadata', finish);
        primary.addEventListener('error', finish);
      });
      if (generation !== applyGenerationRef.current) {
        return;
      }
    }

    if (seekTargetSec != null) {
      try {
        primary.currentTime = seekTargetSec;
      } catch {
        /* not ready */
      }
      applyingRemote.current = false;
      setPositionMs(primary.currentTime * 1000);
      maybeUpdateCrossfade();
    } else if (skipLoopRestartSeek) {
      applyingRemote.current = false;
      setPositionMs(primary.currentTime * 1000);
    }

    const nativeLoop = shouldUseNativeTrackLoop({
      loopTrack: state.playback.loopTrack,
      mediaKind: currentTrack.mediaKind,
      partCount: currentTrack.partCount,
    });
    const bufferLoopActive = bufferLoopActiveRef.current;
    primary.loop = bufferLoopActive ? false : nativeLoop;
    primary.preload = nativeLoop ? 'auto' : 'metadata';

    if (bufferLoopActive) {
      primary.muted = true;
      primary.pause();
      const bufferPlayer = bufferLoopPlayerRef.current;
      if (bufferPlayer) {
        bufferPlayer.setVolume(state.playback.volume);
        // Each wrap makes the server report a seek to 0. The buffer has already
        // wrapped, so seeking again would restart it and break the seamless loop.
        const skipBufferRestartSeek = shouldSkipLoopRestartSeek({
          loopTrack: state.playback.loopTrack,
          trackChanged,
          positionMs: state.playback.positionMs,
          currentTimeSec:
            bufferPlayer.getPositionSec() - bufferPlayer.getLoopRegion().loopStart,
          paused: !bufferPlayer.isPlaying(),
        });
        if ((trackChanged || seekChanged) && !skipBufferRestartSeek) {
          bufferPlayer.seek(state.playback.positionMs);
        }
        if (state.playback.status === 'playing') {
          bufferPlayer.play();
        } else {
          bufferPlayer.pause();
        }
        setPositionMs(bufferPlayer.getPositionMs());
      }
      applyingRemote.current = false;
      return;
    }

    primary.muted = false;

    if (!crossfadeRef.current?.active) {
      primary.volume = state.playback.volume;
    } else {
      const trackDurationMs = currentTrack.durationMs ?? 0;
      const durationMs = seekBarDurationLabelMs({
        trackDurationMs,
        liveAudioDurationMs: liveAudioDurationMsRef.current,
      });
      const remainingMs = trackRemainingMs(durationMs, primary.currentTime * 1000);
      applyCrossfadeVolumes(
        remainingMs,
        crossfadeRef.current.overlapStartRemainingMs,
      );
    }

    if (generation !== applyGenerationRef.current) {
      return;
    }

    const incoming = getIncoming();
    if (state.playback.status === 'playing') {
      try {
        await primary.play();
        if (crossfadeRef.current?.active && incoming?.paused) {
          void incoming.play().catch(() => undefined);
        }
      } catch {
        /* autoplay may be blocked until a click */
      }
    } else {
      primary.pause();
      if (crossfadeRef.current?.active) {
        incoming?.pause();
      }
    }
  }, [
    applyCrossfadeVolumes,
    cancelCrossfade,
    clearIncomingElement,
    currentTrack?.audioVersion,
    currentTrack?.id,
    currentTrack?.mediaKind,
    getIncoming,
    getPrimary,
    isPlayer,
    clockStore,
    maybeUpdateCrossfade,
    state.karaoke,
    state.playback.loopTrack,
    bufferLoopEpoch,
    state.playback.partIndex,
    state.playback.playerClientId,
    state.playback.seekSeq,
    state.playback.status,
    state.playback.volume,
    movieStreamEpoch,
    showSeekTarget,
    swapPrimaryIncoming,
  ]);

  useEffect(() => {
    void applyPlayback();
  }, [applyPlayback]);

  useEffect(() => {
    if (state.settings.crossfadeSeconds <= 0 || state.playback.loopTrack) {
      cancelCrossfade();
    }
  }, [cancelCrossfade, state.playback.loopTrack, state.settings.crossfadeSeconds]);

  useEffect(() => {
    const primary = getPrimary();
    const engine = karaokeEngineRef.current;
    if (primary && !isMovieTrack(currentTrack) && primary instanceof HTMLAudioElement) {
      engine.bind(primary);
    }
    if (isPlayer && !isMovieTrack(currentTrack)) {
      engine.applyState(state.karaoke, currentTrack);
    }
  }, [currentTrack, getPrimary, isPlayer, state.karaoke]);

  useEffect(() => {
    if (!isPlayer || !currentTrack || isMovieTrack(currentTrack)) {
      teardownBufferLoop();
      return;
    }
    const wantsBuffer = shouldUseSampleAccurateBufferLoop({
      loopTrack: state.playback.loopTrack,
      track: currentTrack,
    });
    if (!wantsBuffer) {
      teardownBufferLoop();
      return;
    }

    let cancelled = false;
    const load = async () => {
      const engine = karaokeEngineRef.current;
      const ctx = await engine.ensureContext();
      if (!ctx || cancelled) {
        return;
      }
      const primary = getPrimary();
      if (primary && primary instanceof HTMLAudioElement) {
        engine.bind(primary);
      }
      const url = resolveAudioSrc(currentTrack, state.karaoke);
      teardownBufferLoop();
      if (cancelled) {
        return;
      }
      const player = new BufferLoopPlayer(ctx);
      const ok = await player.loadFromUrl(url, currentTrack);
      if (!ok || cancelled) {
        player.release();
        return;
      }
      // Only silence the element once the buffer is known to reach the speakers.
      const connected = await engine.connectExternalPlayback(player.output);
      if (!connected || cancelled) {
        if (engine.getExternalPlaybackOutput() === player.output) {
          engine.setExternalPlaybackOutput(null);
        }
        player.release();
        return;
      }
      engine.applyState(stateRef.current.karaoke, currentTrack);
      // Take over from wherever the element has got to while we were decoding.
      const element = getPrimary();
      player.seek(
        element && element.readyState >= 1
          ? element.currentTime * 1000
          : stateRef.current.playback.positionMs,
      );
      bufferLoopPlayerRef.current = player;
      bufferLoopActiveRef.current = true;
      lastBufferPositionSecRef.current = player.getPositionSec();
      setBufferLoopEpoch((value) => value + 1);
    };
    void load();
    return () => {
      cancelled = true;
      teardownBufferLoop();
    };
  }, [
    currentTrack?.audioVersion,
    currentTrack?.id,
    currentTrack?.loopEndMs,
    currentTrack?.loopStartMs,
    currentTrack?.sampleAccurateLoop,
    getPrimary,
    isPlayer,
    state.karaoke.mode,
    state.karaoke.stem?.status,
    state.karaoke.stem?.url,
    state.playback.loopTrack,
    teardownBufferLoop,
  ]);

  useEffect(() => {
    if (!isPlayer || !bufferLoopActiveRef.current) {
      return;
    }
    let frame = 0;
    const tick = () => {
      const player = bufferLoopPlayerRef.current;
      if (!player || !bufferLoopActiveRef.current) {
        return;
      }
      const positionSec = player.getPositionSec();
      const region = player.getLoopRegion();
      if (
        didBufferLoopWrap({
          previousPositionSec: lastBufferPositionSecRef.current,
          currentPositionSec: positionSec,
          loopStartSec: region.loopStart,
          loopEndSec: region.loopEnd,
        }) &&
        !loopRestartSent.current
      ) {
        loopRestartSent.current = true;
        queueMicrotask(() => {
          void api.ended(clientId);
        });
      }
      if (positionSec > region.loopStart + 0.05) {
        loopRestartSent.current = false;
      }
      lastBufferPositionSecRef.current = positionSec;
      setPositionMs(positionSec * 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [bufferLoopEpoch, clientId, isPlayer, setPositionMs]);

  useEffect(() => {
    return () => {
      teardownBufferLoop();
      karaokeEngineRef.current.dispose();
    };
  }, [teardownBufferLoop]);

  useEffect(() => {
    const elements = [audioARef.current, audioBRef.current, videoRef.current].filter(
      (element): element is HTMLMediaElement => element != null,
    );
    if (elements.length === 0) {
      return;
    }

    const isPrimaryEvent = (event: Event) => event.target === getPrimary();

    const applyPrimaryDuration = (primary: HTMLMediaElement | null) => {
      if (!primary || !isPlayer || !Number.isFinite(primary.duration) || primary.duration <= 0) {
        liveAudioDurationMsRef.current = 0;
        setLiveAudioDurationMs(0);
        return;
      }
      const durationMs = Math.round(primary.duration * 1000);
      liveAudioDurationMsRef.current = durationMs;
      setLiveAudioDurationMs(durationMs);
    };

    const syncPosition = (event: Event) => {
      if (!isPlayer || !isPrimaryEvent(event)) {
        return;
      }
      if (bufferLoopActiveRef.current) {
        return;
      }
      const primary = getPrimary();
      if (!primary) {
        return;
      }
      const offset = isMovieTrack(stateRef.current.playback.currentTrack)
        ? movieStartMsRef.current
        : 0;
      const currentTimeSec = primary.currentTime;
      if (currentTimeSec > 1) {
        loopRestartSent.current = false;
      }
      if (
        shouldUseNativeTrackLoop({
          loopTrack: stateRef.current.playback.loopTrack,
          mediaKind: stateRef.current.playback.currentTrack?.mediaKind,
          partCount: stateRef.current.playback.currentTrack?.partCount,
          playbackMode: isMovieTrack(stateRef.current.playback.currentTrack)
            ? movieModeRef.current
            : null,
        }) &&
        didMediaLoopWrap({
          previousTimeSec: lastMediaTimeSec.current,
          currentTimeSec,
          durationSec: primary.duration,
        }) &&
        !loopRestartSent.current
      ) {
        loopRestartSent.current = true;
        // Keep the wrap turn short so the media element's seek can finish.
        queueMicrotask(() => {
          void api.ended(clientId);
        });
      }
      lastMediaTimeSec.current = currentTimeSec;
      const nextMs = offset + currentTimeSec * 1000;
      if (positionRaf.current != null) {
        cancelAnimationFrame(positionRaf.current);
      }
      positionRaf.current = requestAnimationFrame(() => {
        positionRaf.current = null;
        setPositionMs(nextMs);
        maybeUpdateCrossfade();
      });
    };
    const syncDuration = (event: Event) => {
      if (!isPrimaryEvent(event)) {
        return;
      }
      applyPrimaryDuration(getPrimary());
    };
    const onEnded = (event: Event) => {
      if (!isPlayer || !isPrimaryEvent(event)) {
        return;
      }
      if (applyingRemote.current) {
        return;
      }
      if (crossfadeRef.current?.active) {
        pendingPromoteRef.current = true;
      }
      const primary = getPrimary();
      const session = stateRef.current;
      const alreadyRestarting = loopRestartSent.current;
      if (
        primary &&
        shouldUseNativeTrackLoop({
          loopTrack: session.playback.loopTrack,
          mediaKind: session.playback.currentTrack?.mediaKind,
          partCount: session.playback.currentTrack?.partCount,
          playbackMode: isMovieTrack(session.playback.currentTrack)
            ? movieModeRef.current
            : null,
        })
      ) {
        // Fallback if the element still fires ended instead of wrapping itself.
        try {
          primary.currentTime = 0;
        } catch {
          /* not ready */
        }
        void primary.play().catch(() => undefined);
        setPositionMs(0);
      }
      if (!alreadyRestarting) {
        loopRestartSent.current = true;
        void api.ended(clientId);
      }
    };

    for (const element of elements) {
      element.addEventListener('timeupdate', syncPosition);
      element.addEventListener('seeked', syncPosition);
      element.addEventListener('loadedmetadata', syncDuration);
      element.addEventListener('durationchange', syncDuration);
      element.addEventListener('ended', onEnded);
    }
    applyPrimaryDuration(getPrimary());
    return () => {
      if (positionRaf.current != null) {
        cancelAnimationFrame(positionRaf.current);
        positionRaf.current = null;
      }
      for (const element of elements) {
        element.removeEventListener('timeupdate', syncPosition);
        element.removeEventListener('seeked', syncPosition);
        element.removeEventListener('loadedmetadata', syncDuration);
        element.removeEventListener('durationchange', syncDuration);
        element.removeEventListener('ended', onEnded);
      }
    };
  }, [clientId, getPrimary, isPlayer, maybeUpdateCrossfade]);

  useEffect(() => {
    if (!isPlayer) {
      if (state.playback.status === 'playing') {
        const started = Date.now();
        const base = state.playback.positionMs;
        const tick = window.setInterval(() => {
          setPositionMs(base + (Date.now() - started));
        }, 200);
        return () => window.clearInterval(tick);
      }
      setPositionMs(state.playback.positionMs);
      return;
    }

    checkpointTimer.current = window.setInterval(() => {
      const primary = getPrimary();
      if (!primary || primary.paused || applyingRemote.current) {
        return;
      }
      const offset = isMovieTrack(stateRef.current.playback.currentTrack)
        ? movieStartMsRef.current
        : 0;
      void api.checkpoint(Math.round(offset + primary.currentTime * 1000), clientId);
    }, 1000);
    return () => {
      if (checkpointTimer.current) {
        window.clearInterval(checkpointTimer.current);
      }
    };
  }, [
    clientId,
    getPrimary,
    isPlayer,
    state.playback.positionMs,
    state.playback.seekSeq,
    state.playback.status,
  ]);

  const value = useMemo<SessionContextValue>(
    () => ({
      clientId,
      state,
      isPlayer,
      lyrics,
      connected,
      moviePlayback,
      movieAudioId,
      movieSubtitleId,
      setMovieAudioId,
      setMovieSubtitleId,
    }),
    [
      clientId,
      state,
      isPlayer,
      lyrics,
      connected,
      moviePlayback,
      movieAudioId,
      movieSubtitleId,
      setMovieAudioId,
      setMovieSubtitleId,
    ],
  );

  return (
    <SessionContext.Provider value={value}>
      <PlaybackClockStoreContext.Provider value={clockStore}>
        <audio ref={audioARef} preload="metadata" />
        <audio ref={audioBRef} preload="metadata" hidden />
        <MovieVideoStage
          hidden={!isPlayer || !isMovieTrack(state.playback.currentTrack)}
          videoRef={videoRef}
          track={isMovieTrack(state.playback.currentTrack) ? state.playback.currentTrack : null}
          partIndex={state.playback.partIndex ?? 0}
          playback={moviePlayback}
          audioId={movieAudioId}
          subtitleId={movieSubtitleId}
          onAudioChange={setMovieAudioId}
          onSubtitleChange={setMovieSubtitleId}
        />
        {children}
      </PlaybackClockStoreContext.Provider>
    </SessionContext.Provider>
  );
}

export function trackLabel(track: TrackDto | null): string {
  if (!track) {
    return 'Nothing queued';
  }
  return track.artist ? `${track.artist} — ${track.title}` : track.title;
}
