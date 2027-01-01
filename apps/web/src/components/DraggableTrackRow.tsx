import { useDraggable } from '@dnd-kit/core';
import { MouseEvent, useState } from 'react';
import { FiFolderMinus, FiMove, FiPause, FiPlay, FiTag } from 'react-icons/fi';
import { TrackDto } from '@karaokej/shared';
import { api } from '../api';
import { trackDragId } from '../dnd/dragIds';
import { isMovieTrack } from '../audio/resolveAudioSrc';
import { formatDuration, karaokeStemBadge } from '../format';
import { ExplorerLayout } from '../explorer/explorerLayout';
import { useSession } from '../session/SessionProvider';
import { CoverArt } from './CoverArt';
import { IconMenu, IconMenuItem } from './IconMenu';
import { LyricStatusBadge } from './LyricStatusBadge';
import { ProcessingText } from './ProcessingText';
import { StarRating } from './StarRating';
import { isInteractiveTrackTarget, TrackMain } from './TrackMain';
import { ArtistSearchTerms, TrackSearchTerm } from './TrackSearchTerm';

interface DraggableTrackRowProps {
  track: TrackDto;
  layout?: ExplorerLayout;
  selected: boolean;
  batchDragging: boolean;
  batchTrackIds: number[];
  fetching: boolean;
  onFetchLyrics: (trackId: number) => void;
  onRate: (trackId: number, rating: number) => void;
  onToggleSampleAccurateLoop: (track: TrackDto) => void;
  onApplySearchTerm: (term: string) => void;
  onOpenAlbum?: (track: TrackDto) => void;
  onPlay: (track: TrackDto) => void;
  onEditMetadata: (track: TrackDto) => void;
  onRemoveAiStem: (track: TrackDto) => void;
  onDeleteFile: (track: TrackDto) => void;
  onShowCover: (track: TrackDto) => void;
  onManageTags: (track: TrackDto) => void;
  onToggleSelect: (track: TrackDto) => void;
  showTrackNo?: boolean;
}

function buildTrackMenuItems(
  track: TrackDto,
  movie: boolean,
  grid: boolean,
  openFolderDesktop: ((path: string) => Promise<string | null | void>) | undefined,
  handlers: {
    onManageTags: (track: TrackDto) => void;
    onEditMetadata: (track: TrackDto) => void;
    onShowCover: (track: TrackDto) => void;
    onToggleSampleAccurateLoop: (track: TrackDto) => void;
    onRemoveAiStem: (track: TrackDto) => void;
    onDeleteFile: (track: TrackDto) => void;
    copyFilePath: () => Promise<void>;
    openFilePath: () => Promise<void>;
  },
): IconMenuItem[] {
  return [
    ...(movie && grid
      ? [
          {
            id: 'show-cover',
            label: 'Show cover',
            onSelect: () => handlers.onShowCover(track),
          },
        ]
      : []),
    ...(movie
      ? [
          {
            id: 'manage-tags',
            label: 'Manage tags',
            onSelect: () => handlers.onManageTags(track),
          },
        ]
      : [
          {
            id: 'edit-metadata',
            label: 'Edit metadata',
            onSelect: () => handlers.onEditMetadata(track),
          },
          {
            id: 'manage-tags',
            label: 'Manage tags',
            onSelect: () => handlers.onManageTags(track),
          },
          {
            id: 'artist-bio',
            label: 'Artist bio',
            onSelect: () => handlers.onShowCover(track),
          },
          {
            id: 'sample-accurate-loop',
            label: track.sampleAccurateLoop
              ? 'Disable sample-accurate loop'
              : 'Sample-accurate loop',
            onSelect: () => handlers.onToggleSampleAccurateLoop(track),
          },
        ]),
    {
      id: 'copy-file-path',
      label: 'Copy file path',
      onSelect: handlers.copyFilePath,
    },
    ...(openFolderDesktop
      ? [
          {
            id: 'open-file-path',
            label: 'Open file path',
            onSelect: handlers.openFilePath,
          },
        ]
      : []),
    ...(!movie && track.karaokeStemStatus === 'ready'
      ? [
          {
            id: 'remove-ai-stem',
            label: 'Remove AI stem',
            onSelect: () => handlers.onRemoveAiStem(track),
          },
        ]
      : []),
    ...(movie
      ? []
      : [
          {
            id: 'delete-file',
            label: 'Delete file',
            variant: 'danger' as const,
            onSelect: () => handlers.onDeleteFile(track),
          },
        ]),
  ];
}

export function DraggableTrackRow({
  track,
  layout = 'list',
  selected,
  batchDragging,
  batchTrackIds,
  fetching,
  onFetchLyrics,
  onRate,
  onToggleSampleAccurateLoop,
  onApplySearchTerm,
  onOpenAlbum,
  onPlay,
  onEditMetadata,
  onRemoveAiStem,
  onDeleteFile,
  onShowCover,
  onManageTags,
  onToggleSelect,
  showTrackNo = false,
}: DraggableTrackRowProps) {
  const { state } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: trackDragId(track.id),
    data: { kind: 'track', track, trackIds: batchTrackIds },
  });
  const showDragging = isDragging || batchDragging;
  const movie = isMovieTrack(track);
  const stemBadge = movie ? null : karaokeStemBadge(track.karaokeStemStatus);
  const tagsPending = !movie && track.metadataStatus === 'pending';
  const PlacementIcon =
    track.libraryPlacement === 'outside_main'
      ? FiFolderMinus
      : track.libraryPlacement === 'in_main_unsorted'
        ? FiMove
        : null;
  const placementTitle =
    track.libraryPlacement === 'outside_main'
      ? 'Outside main library — click to edit metadata'
      : track.libraryPlacement === 'in_main_unsorted'
        ? 'Not in main library layout — click to edit metadata'
        : null;
  const placementLabel =
    track.libraryPlacement === 'outside_main'
      ? 'Outside main library'
      : track.libraryPlacement === 'in_main_unsorted'
        ? 'Not in main library layout'
        : null;
  const isCurrentPlaying =
    state.playback.status === 'playing' &&
    state.playback.currentTrack?.id === track.id;

  const copyFilePath = async () => {
    const { path } = await api.trackPath(track.id);
    await navigator.clipboard.writeText(path);
  };

  const openFolderDesktop = window.karaokejDesktop?.openContainingFolder;

  const openFilePath = async () => {
    if (!openFolderDesktop) {
      return;
    }
    try {
      const { path } = await api.trackPath(track.id);
      const err = await openFolderDesktop(path);
      if (err) {
        window.alert(err);
      }
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    }
  };

  const menuItems = buildTrackMenuItems(track, movie, layout === 'grid', openFolderDesktop, {
    onManageTags,
    onEditMetadata,
    onShowCover,
    onToggleSampleAccurateLoop,
    onRemoveAiStem,
    onDeleteFile,
    copyFilePath,
    openFilePath,
  });

  const rowHandlers = {
    onClick: (event: MouseEvent) => {
      if (event.detail > 1) {
        return;
      }
      if (isInteractiveTrackTarget(event.target)) {
        return;
      }
      onToggleSelect(track);
    },
    onDoubleClick: (event: MouseEvent) => {
      if (isInteractiveTrackTarget(event.target)) {
        return;
      }
      onPlay(track);
    },
  };

  const playButton = (
    <button
      type="button"
      className={`icon-btn${isCurrentPlaying ? ' play-live' : ''}`}
      title={isCurrentPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
      aria-label={isCurrentPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
      onClick={() => {
        if (isCurrentPlaying) {
          void api.pause();
          return;
        }
        onPlay(track);
      }}
    >
      {isCurrentPlaying ? <FiPause aria-hidden /> : <FiPlay aria-hidden />}
    </button>
  );

  if (layout === 'grid') {
    const artistSearchable =
      track.artist != null && track.artist.trim() !== '' && !movie;
    return (
      <li
        ref={setNodeRef}
        className={[
          'track-grid-item',
          selected ? 'selected' : '',
          showDragging ? 'dragging' : '',
          menuOpen ? 'menu-open' : '',
          isCurrentPlaying ? 'is-playing' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        {...rowHandlers}
      >
        <div className="track-grid-cover-wrap">
          <div
            className="track-grid-cover"
            title="Drag to add to queue"
            {...listeners}
          >
            <CoverArt track={track} size={192} variant="lg" className="track-grid-cover-art" />
          </div>
          <div className="track-grid-cover-actions">
            {playButton}
            <IconMenu
              ariaLabel={`Actions for ${track.title}`}
              items={menuItems}
              onOpenChange={setMenuOpen}
            />
          </div>
        </div>
        <div className="track-grid-meta">
          <strong className="track-grid-title">
            {showTrackNo && track.trackNo != null ? (
              <span className="track-no">{track.trackNo}</span>
            ) : null}
            <TrackSearchTerm term={track.title} onApplySearchTerm={onApplySearchTerm} />
          </strong>
          {movie ? (
            track.year != null ? (
              <span className="track-grid-line muted">{track.year}</span>
            ) : null
          ) : (
            <>
              <span className="track-grid-line">
                {artistSearchable ? (
                  <ArtistSearchTerms
                    artist={track.artist!}
                    onApplySearchTerm={onApplySearchTerm}
                  />
                ) : (
                  track.artist ?? 'Unknown artist'
                )}
              </span>
              {track.album ? (
                <span className="track-grid-line muted">
                  {onOpenAlbum ? (
                    <TrackSearchTerm
                      term={track.album}
                      onApplySearchTerm={() => {
                        onApplySearchTerm(track.album!);
                        onOpenAlbum(track);
                      }}
                    />
                  ) : (
                    <TrackSearchTerm term={track.album} onApplySearchTerm={onApplySearchTerm} />
                  )}
                </span>
              ) : null}
            </>
          )}
          <div className="track-grid-footer">
            <span className="time">{formatDuration(track.durationMs)}</span>
            <StarRating
              value={track.rating}
              compact
              ariaLabel={`Rate ${track.title}`}
              onConfirm={(rating) => onRate(track.id, rating)}
            />
          </div>
        </div>
      </li>
    );
  }

  return (
    <li
      ref={setNodeRef}
      className={`${selected ? 'selected' : ''}${showDragging ? ' dragging' : ''}`.trim() || undefined}
      {...rowHandlers}
    >
      <CoverArt
        track={track}
        size={48}
        fillRow={track.tags.length > 0}
        onClick={() => onShowCover(track)}
      />
      <TrackMain
        track={track}
        title="Drag to add to queue"
        showTrackNo={showTrackNo}
        onApplySearchTerm={onApplySearchTerm}
        onOpenAlbum={movie ? undefined : onOpenAlbum}
        {...listeners}
      />
      <div className="track-meta">
        {movie ? null : (
          <LyricStatusBadge
            status={track.lyricStatus}
            fetching={fetching}
            onFetch={() => onFetchLyrics(track.id)}
          />
        )}
        {!movie && PlacementIcon && placementTitle && placementLabel ? (
          <button
            type="button"
            className="status-icon warn"
            title={placementTitle}
            aria-label={placementLabel}
            onClick={() => onEditMetadata(track)}
          >
            <PlacementIcon aria-hidden />
          </button>
        ) : null}
        {tagsPending ? (
          <span
            className="status-icon warn"
            title="Filename only; tags not read yet"
            aria-label="Tags pending"
          >
            <FiTag aria-hidden />
          </span>
        ) : null}
        {stemBadge ? (
          <span className={`badge ${stemBadge.tone}`} title={stemBadge.title}>
            {stemBadge.processing ? (
              <ProcessingText>{stemBadge.label}</ProcessingText>
            ) : (
              stemBadge.label
            )}
          </span>
        ) : null}
        <span className="time">{formatDuration(track.durationMs)}</span>
        <StarRating
          value={track.rating}
          compact
          ariaLabel={`Rate ${track.title}`}
          onConfirm={(rating) => onRate(track.id, rating)}
        />
        {playButton}
        <IconMenu ariaLabel={`Actions for ${track.title}`} items={menuItems} />
      </div>
    </li>
  );
}