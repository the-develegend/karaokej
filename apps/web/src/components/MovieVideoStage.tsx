import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { FiMove, FiPause, FiPlay, FiRotateCcw, FiX } from 'react-icons/fi';
import type {
  MovieAudioStreamDto,
  MoviePlaybackInfoDto,
  MovieSubtitleStreamDto,
  TrackDto,
} from '@karaokej/shared';
import { api } from '../api';
import { formatDuration } from '../format';
import {
  movieAudioStreamLabel,
  movieSubtitleStreamLabel,
} from '../player/movieStreamLabel';
import {
  seekBarDisplayedMs,
  seekBarDurationLabelMs,
  seekBarMaxMs,
  seekChangeAction,
} from '../player/seekBar';
import { useVideoStageLayout } from '../player/useVideoStageLayout';
import type { VideoStageCorner } from '../player/videoStageLayout';
import { cueTextAt, parseWebVtt, type WebVttCue } from '../player/webvtt';
import { usePlaybackClock, useSession } from '../session/SessionProvider';

const CONTROLS_HIDE_MS = 3000;
const JUMP_MS = 10_000;
/** A single click waits this long, so a double click does not also play or pause. */
const CLICK_DELAY_MS = 300;
const RESIZE_CORNERS: VideoStageCorner[] = ['nw', 'ne', 'sw', 'se'];

function StreamMenu({
  label,
  valueLabel,
  options,
  selectedId,
  onSelect,
  onOpenChange,
}: {
  label: string;
  valueLabel: string;
  options: Array<{ id: string | null; label: string }>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const setMenuOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="player-video-menu" ref={rootRef}>
      <button
        type="button"
        className="player-video-menu-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setMenuOpen(!open)}
      >
        {label}: {valueLabel}
      </button>
      {open && (
        <ul className="player-video-menu-list" role="listbox" aria-label={label}>
          {options.map((option) => (
            <li key={option.id ?? 'off'}>
              <button
                type="button"
                role="option"
                aria-selected={option.id === selectedId}
                onClick={() => {
                  onSelect(option.id);
                  setMenuOpen(false);
                }}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function MovieVideoStage({
  hidden,
  videoRef,
  track,
  partIndex,
  playback,
  audioId,
  subtitleId,
  onAudioChange,
  onSubtitleChange,
}: {
  hidden: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  track: TrackDto | null;
  partIndex: number;
  playback: MoviePlaybackInfoDto | null;
  audioId: string | null;
  subtitleId: string | null;
  onAudioChange: (id: string) => void;
  onSubtitleChange: (id: string | null) => void;
}) {
  const { state } = useSession();
  const { liveAudioDurationMs, positionMs } = usePlaybackClock();
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const fullscreenRef = useRef(false);
  const menuOpenCountRef = useRef(0);
  const scrubbingRef = useRef(false);
  const pointerDownRef = useRef(false);
  const [cues, setCues] = useState<WebVttCue[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);
  const [closed, setClosed] = useState(false);
  const clickTimerRef = useRef<number | null>(null);
  const stageHidden = hidden || closed;
  const floating = useVideoStageLayout({
    stageRef,
    frameRef,
    videoRef,
    hidden: stageHidden,
    fullscreen,
  });

  // A closed video comes back when playback starts again or another item is chosen.
  // While closing, the status is still "playing", so only a change to it counts.
  const playbackStatus = state.playback.status;
  const queueItemId = state.playback.currentQueueItemId;
  useEffect(() => {
    if (playbackStatus === 'playing') {
      setClosed(false);
    }
  }, [playbackStatus]);
  useEffect(() => {
    setClosed(false);
  }, [queueItemId]);
  const audioStreams = playback?.audioStreams ?? [];
  const subtitleStreams = playback?.subtitleStreams ?? [];
  const selectedSubtitle =
    subtitleStreams.find((stream) => stream.id === subtitleId) ?? null;
  const selectedSubtitleId = selectedSubtitle?.id ?? null;
  const selectedSubtitleKind = selectedSubtitle?.kind ?? null;
  const trackId = track?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    setCues([]);
    if (
      trackId == null ||
      !selectedSubtitleId ||
      selectedSubtitleKind !== 'text'
    ) {
      return;
    }
    void api
      .movieSubtitles(trackId, partIndex, selectedSubtitleId, (raw) => {
        if (!cancelled) {
          setCues(parseWebVtt(raw));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCues([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [trackId, partIndex, selectedSubtitleId, selectedSubtitleKind]);

  useEffect(() => {
    setScrub(null);
    scrubbingRef.current = false;
    pointerDownRef.current = false;
  }, [trackId, state.playback.seekSeq]);

  const subtitleText = useMemo(
    () => (selectedSubtitle?.kind === 'text' ? cueTextAt(cues, positionMs) : null),
    [cues, positionMs, selectedSubtitle],
  );

  const audioOptions = audioStreams.map((stream: MovieAudioStreamDto, index) => ({
    id: stream.id,
    label: movieAudioStreamLabel(stream, index + 1),
  }));
  const subtitleOptions = [
    { id: null, label: 'Off' },
    ...subtitleStreams.map((stream: MovieSubtitleStreamDto, index) => ({
      id: stream.id,
      label: movieSubtitleStreamLabel(stream, index + 1),
    })),
  ];
  const audioLabel =
    audioOptions.find((option) => option.id === audioId)?.label ?? 'Default';
  const subtitleLabel =
    subtitleOptions.find((option) => option.id === subtitleId)?.label ?? 'Off';
  const playing = state.playback.status === 'playing';
  const playLabel = playing ? 'Pause' : 'Play';
  const trackDurationMs = track?.durationMs ?? 0;
  const durationLabelMs = seekBarDurationLabelMs({
    trackDurationMs,
    liveAudioDurationMs,
  });
  const seekMax = seekBarMaxMs({
    trackDurationMs,
    liveAudioDurationMs,
    positionMs,
  });
  const displayed = seekBarDisplayedMs({ scrub, positionMs });

  const clearHideControlsTimer = () => {
    if (hideControlsTimerRef.current != null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  };

  // The stream menus only share a bar with the play controls in fullscreen.
  const keepControls = () =>
    scrubbingRef.current || (fullscreenRef.current && menuOpenCountRef.current > 0);

  const scheduleHideControls = () => {
    clearHideControlsTimer();
    if (keepControls()) {
      return;
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      hideControlsTimerRef.current = null;
      if (!keepControls()) {
        setControlsVisible(false);
      }
    }, CONTROLS_HIDE_MS);
  };

  const revealControls = () => {
    setControlsVisible(true);
    scheduleHideControls();
  };

  const hideControlsOnLeave = () => {
    if (scrubbingRef.current) {
      return;
    }
    clearHideControlsTimer();
    setControlsVisible(false);
  };

  const handleMenuOpenChange = (open: boolean) => {
    menuOpenCountRef.current = Math.max(
      0,
      menuOpenCountRef.current + (open ? 1 : -1),
    );
    if (!fullscreenRef.current) {
      return;
    }
    if (open) {
      setControlsVisible(true);
      clearHideControlsTimer();
      return;
    }
    scheduleHideControls();
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      const active = document.fullscreenElement === stageRef.current;
      fullscreenRef.current = active;
      setFullscreen(active);
      revealControls();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      clearHideControlsTimer();
    };
  }, []);

  const commitSeek = (value: number) => {
    // Hold the target until seekSeq confirms it, so the bar does not fall back
    // to the old position while the request is in flight.
    setScrub(value);
    api.seek(value).catch(() => {
      setScrub((current) => (current === value ? null : current));
    });
  };

  const jumpBy = (deltaMs: number) => {
    // From the shown position, so repeated jumps add up while a seek is pending.
    const next = Math.min(Math.max(0, displayed + deltaMs), seekMax);
    commitSeek(next);
    revealControls();
  };

  const togglePlay = () => {
    void (playing ? api.pause() : api.play());
    revealControls();
  };

  const clearClickTimer = () => {
    if (clickTimerRef.current != null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
  };

  useEffect(() => clearClickTimer, []);

  const handleFrameClick = (event: ReactMouseEvent) => {
    if (floating.lastPressWasDrag() || event.detail > 1) {
      return;
    }
    clearClickTimer();
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      togglePlay();
    }, CLICK_DELAY_MS);
  };

  const handleFrameDoubleClick = () => {
    clearClickTimer();
    toggleFullscreen();
  };

  const closeVideo = () => {
    clearClickTimer();
    if (document.fullscreenElement === stageRef.current) {
      void document.exitFullscreen().catch(() => undefined);
    }
    // Stop the sound at once instead of after the round trip to the server.
    videoRef.current?.pause();
    setClosed(true);
    api.pause().catch(() => setClosed(false));
  };

  const toggleFullscreen = () => {
    const stage = stageRef.current;
    const video = videoRef.current;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (stage?.requestFullscreen) {
      void stage.requestFullscreen().catch(() => undefined);
      return;
    }
    void video?.requestFullscreen?.()?.catch(() => undefined);
  };

  const transport = (
    <div className="player-video-transport">
      <button
        type="button"
        className="player-video-jump"
        onClick={() => jumpBy(-JUMP_MS)}
        title="Back 10 seconds"
        aria-label="Back 10 seconds"
      >
        −10
      </button>
      <button
        type="button"
        className="icon-btn"
        onClick={togglePlay}
        title={playLabel}
        aria-label={playLabel}
      >
        {playing ? <FiPause aria-hidden /> : <FiPlay aria-hidden />}
      </button>
      <button
        type="button"
        className="player-video-jump"
        onClick={() => jumpBy(JUMP_MS)}
        title="Forward 10 seconds"
        aria-label="Forward 10 seconds"
      >
        +10
      </button>
      <input
        className="seek"
        type="range"
        min={0}
        max={seekMax}
        value={Math.min(displayed, seekMax)}
        onPointerDown={() => {
          pointerDownRef.current = true;
          scrubbingRef.current = true;
          setControlsVisible(true);
          clearHideControlsTimer();
        }}
        onPointerUp={(event) => {
          pointerDownRef.current = false;
          scrubbingRef.current = false;
          commitSeek(Number(event.currentTarget.value));
          scheduleHideControls();
        }}
        onPointerCancel={() => {
          pointerDownRef.current = false;
          scrubbingRef.current = false;
          setScrub(null);
          scheduleHideControls();
        }}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (seekChangeAction(pointerDownRef.current) === 'preview') {
            setScrub(value);
            return;
          }
          commitSeek(value);
        }}
        aria-label="Seek"
      />
      <span className="player-time">
        {formatDuration(displayed)} / {formatDuration(durationLabelMs)}
      </span>
    </div>
  );

  // Presses on the controls must not drag, click or double-click the video behind them.
  const overlayProps = {
    onPointerDown: (event: ReactPointerEvent) => event.stopPropagation(),
    onClick: (event: ReactMouseEvent) => event.stopPropagation(),
    onDoubleClick: (event: ReactMouseEvent) => event.stopPropagation(),
    onFocus: revealControls,
    onKeyDown: revealControls,
  };

  return (
    <div
      ref={stageRef}
      className={`player-video-stage${
        controlsVisible ? '' : ' controls-hidden'
      }${floating.enabled ? ' is-floating' : ''}${floating.custom ? ' is-custom' : ''}${
        floating.dragging ? ' is-dragging' : ''
      }`}
      style={floating.stageStyle}
      hidden={stageHidden}
      onMouseMove={fullscreen ? revealControls : undefined}
      onMouseDown={fullscreen ? revealControls : undefined}
    >
      {/* The frame captures the pointer, so clicks land here, not on the video. */}
      <div
        ref={frameRef}
        className="player-video-frame"
        style={floating.frameStyle}
        onClick={handleFrameClick}
        onDoubleClick={handleFrameDoubleClick}
        onMouseMove={fullscreen ? undefined : revealControls}
        onMouseLeave={fullscreen ? undefined : hideControlsOnLeave}
        {...floating.gestureProps(null)}
      >
        <video
          ref={videoRef}
          className="player-video"
          playsInline
          preload="metadata"
        />
        {subtitleText && (
          <div className="player-video-cues" aria-live="polite">
            {subtitleText}
          </div>
        )}
        {!fullscreen && (
          <div className="player-video-overlay" {...overlayProps}>
            {transport}
          </div>
        )}
        <div className="player-video-close" {...overlayProps}>
          <button
            type="button"
            className="icon-btn"
            title="Close video"
            aria-label="Close video"
            onClick={closeVideo}
          >
            <FiX aria-hidden />
          </button>
        </div>
        {floating.enabled &&
          RESIZE_CORNERS.map((corner) => (
            <div
              key={corner}
              className={`player-video-resize is-${corner}`}
              aria-hidden
              onClick={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              {...floating.gestureProps(corner)}
            />
          ))}
      </div>
      <div className="player-video-toolbar">
        {floating.enabled && (
          <button
            type="button"
            className="player-video-move"
            title="Drag to move. Arrow keys move, Shift + arrow keys resize."
            aria-label="Move or resize video. Arrow keys move, Shift and arrow keys resize."
            onKeyDown={floating.onKeyDown}
            {...floating.gestureProps(null)}
          >
            <FiMove aria-hidden />
          </button>
        )}
        {floating.custom && (
          <button
            type="button"
            className="player-video-reset"
            title="Reset video size and position"
            aria-label="Reset video size and position"
            onClick={floating.reset}
          >
            <FiRotateCcw aria-hidden />
          </button>
        )}
        {fullscreen && transport}
        {audioStreams.length > 1 && (
          <StreamMenu
            label="Audio"
            valueLabel={audioLabel}
            options={audioOptions}
            selectedId={audioId}
            onSelect={(id) => {
              if (id) {
                onAudioChange(id);
              }
            }}
            onOpenChange={handleMenuOpenChange}
          />
        )}
        {subtitleStreams.length > 0 && (
          <StreamMenu
            label="Subtitles"
            valueLabel={subtitleLabel}
            options={subtitleOptions}
            selectedId={subtitleId}
            onSelect={onSubtitleChange}
            onOpenChange={handleMenuOpenChange}
          />
        )}
        <button
          type="button"
          className="player-video-fullscreen"
          onClick={toggleFullscreen}
        >
          {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
      </div>
    </div>
  );
}
