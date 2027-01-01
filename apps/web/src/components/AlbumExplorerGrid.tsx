import { Fragment, useMemo, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { AlbumDto, TrackDto } from '@karaokej/shared';
import { FiPlay, FiPlus, FiX } from 'react-icons/fi';
import { albumDragId } from '../dnd/dragIds';
import { shouldRenderAlbumExpansionAfter } from '../explorer/albumGridExpansion';
import { useGridColumnCount } from '../explorer/useGridColumnCount';
import { AlbumExplorerTrackList } from './AlbumExplorerTrackList';
import { CoverArt } from './CoverArt';
import { isInteractiveTrackTarget } from './TrackMain';
import { ArtistSearchTerms } from './TrackSearchTerm';

const GENERATED_ARTIST_LABELS = new Set(['Various artists', 'Unknown artist']);

interface AlbumExplorerGridProps {
  albums: AlbumDto[];
  expandedAlbumKeys: Set<string>;
  onToggleExpanded: (albumKey: string) => void;
  selectedTrackIds: Set<number>;
  orderedSelectedTrackIds: number[];
  activeTrackDragIds: number[] | null;
  fetchingIds: Set<number>;
  onPlayAlbum: (album: AlbumDto) => void;
  onQueueAlbum: (album: AlbumDto) => void;
  onFetchLyrics: (trackId: number) => void;
  onRate: (trackId: number, rating: number) => void;
  onApplySearchTerm: (term: string) => void;
  onOpenAlbum: (track: TrackDto) => void;
  onPlay: (track: TrackDto) => void;
  onEditMetadata: (track: TrackDto) => void;
  onRemoveAiStem: (track: TrackDto) => void;
  onDeleteFile: (track: TrackDto) => void;
  onShowCover: (track: TrackDto) => void;
  onManageTags: (track: TrackDto) => void;
  onToggleSampleAccurateLoop: (track: TrackDto) => void;
  onToggleSelect: (track: TrackDto, rank: number) => void;
}

function AlbumExplorerTile({
  album,
  expanded,
  onToggleExpanded,
  onPlayAlbum,
  onQueueAlbum,
  onApplySearchTerm,
}: {
  album: AlbumDto;
  expanded: boolean;
  onToggleExpanded: () => void;
  onPlayAlbum: (album: AlbumDto) => void;
  onQueueAlbum: (album: AlbumDto) => void;
  onApplySearchTerm: (term: string) => void;
}) {
  const rep = album.tracks[0];
  const albumTrackIds = album.tracks.map((track) => track.id);
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: albumDragId(album.key),
    data: { kind: 'album', trackIds: albumTrackIds },
  });

  const artistSearchable =
    album.artist.trim() !== '' &&
    (!GENERATED_ARTIST_LABELS.has(album.artist) ||
      album.tracks.some((track) => track.artist?.trim() === album.artist));

  const yearSuffix = album.year != null ? ` (${album.year})` : '';

  return (
    <article
      className={[
        'album-grid-tile',
        expanded ? 'expanded' : '',
        isDragging ? 'dragging' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-album-key={album.key}
      ref={setNodeRef}
      onClick={(event) => {
        if (isInteractiveTrackTarget(event.target)) {
          return;
        }
        onToggleExpanded();
      }}
    >
      <div className="album-grid-cover-wrap">
        <div className="album-grid-cover" title="Drag album to queue or playlist" {...listeners}>
          {rep ? (
            <CoverArt
              track={rep}
              size={192}
              variant="lg"
              className="track-grid-cover-art"
            />
          ) : null}
        </div>
        <div className="track-grid-cover-actions album-grid-cover-actions">
          <button
            type="button"
            className="icon-btn"
            title="Play album"
            aria-label="Play album"
            onClick={() => onPlayAlbum(album)}
          >
            <FiPlay aria-hidden />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Add album to queue"
            aria-label="Add album to queue"
            onClick={() => onQueueAlbum(album)}
          >
            <span className="icon-play-plus" aria-hidden>
              <FiPlay />
              <FiPlus className="icon-play-plus-badge" />
            </span>
          </button>
        </div>
      </div>
      <div className="album-grid-meta">
        <h3 className="album-grid-title">
          {album.title}
          {yearSuffix}
        </h3>
        <p className="album-grid-artist">
          {artistSearchable ? (
            <ArtistSearchTerms artist={album.artist} onApplySearchTerm={onApplySearchTerm} />
          ) : (
            album.artist
          )}
        </p>
        <p className="album-grid-count muted">
          {album.trackCount === 1 ? '1 track' : `${album.trackCount} tracks`}
        </p>
      </div>
    </article>
  );
}

export function AlbumExplorerGrid({
  albums,
  expandedAlbumKeys,
  onToggleExpanded,
  selectedTrackIds,
  orderedSelectedTrackIds,
  activeTrackDragIds,
  fetchingIds,
  onPlayAlbum,
  onQueueAlbum,
  onFetchLyrics,
  onRate,
  onApplySearchTerm,
  onOpenAlbum,
  onPlay,
  onEditMetadata,
  onRemoveAiStem,
  onDeleteFile,
  onShowCover,
  onManageTags,
  onToggleSampleAccurateLoop,
  onToggleSelect,
}: AlbumExplorerGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const columnCount = useGridColumnCount(gridRef);

  const expandedAlbumIndex = useMemo(() => {
    const key = albums.find((album) => expandedAlbumKeys.has(album.key))?.key;
    if (!key) {
      return null;
    }
    return albums.findIndex((album) => album.key === key);
  }, [albums, expandedAlbumKeys]);

  const expandedAlbum =
    expandedAlbumIndex != null && expandedAlbumIndex >= 0
      ? albums[expandedAlbumIndex]
      : null;

  const expandedRankOffset =
    expandedAlbumIndex != null && expandedAlbumIndex > 0
      ? albums
          .slice(0, expandedAlbumIndex)
          .reduce((sum, entry) => sum + entry.tracks.length, 0)
      : 0;

  const expandedTracksId = expandedAlbum
    ? `album-tracks-${encodeURIComponent(expandedAlbum.key)}`
    : '';

  return (
    <div className="album-explorer-grid track-grid" ref={gridRef}>
      {albums.map((album, albumIndex) => {
        const expanded = expandedAlbumKeys.has(album.key);
        const showExpansion = shouldRenderAlbumExpansionAfter(
          albumIndex,
          expandedAlbumIndex,
          columnCount,
          albums.length,
        );

        return (
          <Fragment key={album.key}>
            <AlbumExplorerTile
              album={album}
              expanded={expanded}
              onToggleExpanded={() => onToggleExpanded(album.key)}
              onPlayAlbum={onPlayAlbum}
              onQueueAlbum={onQueueAlbum}
              onApplySearchTerm={onApplySearchTerm}
            />
            {showExpansion && expandedAlbum ? (
              <div className="album-grid-expansion">
                <div className="album-grid-expansion-header">
                  <strong>{expandedAlbum.title}</strong>
                  <button
                    type="button"
                    className="icon-btn"
                    title={`Close ${expandedAlbum.title}`}
                    aria-label={`Close ${expandedAlbum.title}`}
                    onClick={() => onToggleExpanded(expandedAlbum.key)}
                  >
                    <FiX aria-hidden />
                  </button>
                </div>
                <AlbumExplorerTrackList
                  album={expandedAlbum}
                  tracksId={expandedTracksId}
                  rankOffset={expandedRankOffset}
                  selectedTrackIds={selectedTrackIds}
                  orderedSelectedTrackIds={orderedSelectedTrackIds}
                  activeTrackDragIds={activeTrackDragIds}
                  fetchingIds={fetchingIds}
                  onFetchLyrics={onFetchLyrics}
                  onRate={onRate}
                  onApplySearchTerm={onApplySearchTerm}
                  onOpenAlbum={onOpenAlbum}
                  onPlay={onPlay}
                  onEditMetadata={onEditMetadata}
                  onRemoveAiStem={onRemoveAiStem}
                  onDeleteFile={onDeleteFile}
                  onShowCover={onShowCover}
                  onManageTags={onManageTags}
                  onToggleSampleAccurateLoop={onToggleSampleAccurateLoop}
                  onToggleSelect={onToggleSelect}
                />
              </div>
            ) : null}
          </Fragment>
        );
      })}
    </div>
  );
}