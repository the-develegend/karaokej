import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { FiPause, FiPlay } from 'react-icons/fi';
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
import { cueTextAt, parseWebVtt, type WebVttCue } from '../player/webvtt';
import { usePlaybackClock, useSession } from '../session/SessionProvider';

const FULLSCREEN_CONTROLS_HIDE_MS = 2000;
const FULLSCREEN_JUMP_MS = 10_000;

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
  const hideControlsTimerRef = useRef<number | null>(null);
  const fullscreenRef = useRef(false);
  const menuOpenCountRef = useRef(0);
  const scrubbingRef = useRef(false);
  const pointerDownRef = useRef(false);
  const [cues, setCues] = useState<WebVttCue[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [scrub, setScrub] = useState<number | null>(null);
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

  const scheduleHideControls = () => {
    clearHideControlsTimer();
    if (
      !fullscreenRef.current ||
      menuOpenCountRef.current > 0 ||
      scrubbingRef.current
    ) {
      return;
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      hideControlsTimerRef.current = null;
      if (
        fullscreenRef.current &&
        menuOpenCountRef.current === 0 &&
        !scrubbingRef.current
      ) {
        setControlsVisible(false);
      }
    }, FULLSCREEN_CONTROLS_HIDE_MS);
  };

  const revealControls = () => {
    setControlsVisible(true);
    scheduleHideControls();
  };

  const handleMenuOpenChange = (open: boolean) => {
    menuOpenCountRef.current = Math.max(
      0,
      menuOpenCountRef.current + (open ? 1 : -1),
    );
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
      setControlsVisible(true);
      if (active) {
        scheduleHideControls();
      } else {
        clearHideControlsTimer();
      }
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
    const next = Math.min(Math.max(0, positionMs + deltaMs), seekMax);
    commitSeek(next);
    revealControls();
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

  return (
    <div
      ref={stageRef}
      className={`player-video-stage${
        fullscreen && !controlsVisible ? ' controls-hidden' : ''
      }`}
      hidden={hidden}
      onMouseMove={fullscreen ? revealControls : undefined}
      onMouseDown={fullscreen ? revealControls : undefined}
    >
      <div className="player-video-frame">
        <video
          ref={videoRef}
          className="player-video"
          playsInline
          preload="metadata"
          onDoubleClick={toggleFullscreen}
        />
        {subtitleText && (
          <div className="player-video-cues" aria-live="polite">
            {subtitleText}
          </div>
        )}
      </div>
      <div className="player-video-toolbar">
        {fullscreen && (
          <div className="player-video-transport">
            <button
              type="button"
              className="player-video-jump"
              onClick={() => jumpBy(-FULLSCREEN_JUMP_MS)}
              title="Back 10 seconds"
              aria-label="Back 10 seconds"
            >
              −10
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                void (playing ? api.pause() : api.play());
                revealControls();
              }}
              title={playLabel}
              aria-label={playLabel}
            >
              {playing ? <FiPause aria-hidden /> : <FiPlay aria-hidden />}
            </button>
            <button
              type="button"
              className="player-video-jump"
              onClick={() => jumpBy(FULLSCREEN_JUMP_MS)}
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
        )}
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
