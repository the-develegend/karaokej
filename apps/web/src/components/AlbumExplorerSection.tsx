import { useDraggable } from '@dnd-kit/core';
import { AlbumDto, TrackDto } from '@karaokej/shared';
import { FiChevronDown, FiChevronRight, FiPlay, FiPlus } from 'react-icons/fi';
import { albumDragId } from '../dnd/dragIds';
import { CoverArt } from './CoverArt';
import { DraggableTrackRow } from './DraggableTrackRow';
import { isInteractiveTrackTarget } from './TrackMain';
import { ArtistSearchTerms } from './TrackSearchTerm';

// Labels the API generates when an album has no single artist.
const GENERATED_ARTIST_LABELS = new Set(['Various artists', 'Unknown artist']);

interface AlbumExplorerSectionProps {
  album: AlbumDto;
  sectionRef?: (node: HTMLElement | null) => void;
  rankOffset: number;
  expanded: boolean;
  onToggleExpanded: () => void;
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

export function AlbumExplorerSection({
  album,
  sectionRef,
  rankOffset,
  expanded,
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
}: AlbumExplorerSectionProps) {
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
  const tracksId = `album-tracks-${encodeURIComponent(album.key)}`;
  const toggleLabel = `${expanded ? 'Collapse' : 'Expand'} ${album.title}`;

  return (
    <section
      className="album-explorer-section"
      ref={sectionRef}
      data-album-key={album.key}
    >
      <div
        className={`album-explorer-header${isDragging ? ' dragging' : ''}`}
        ref={setNodeRef}
        {...listeners}
        onClick={(event) => {
          if (isInteractiveTrackTarget(event.target)) {
            return;
          }
          onToggleExpanded();
        }}
      >
        <button
          type="button"
          className="album-explorer-toggle"
          title={toggleLabel}
          aria-label={toggleLabel}
          aria-expanded={expanded}
          aria-controls={expanded ? tracksId : undefined}
          onClick={onToggleExpanded}
        >
          {expanded ? <FiChevronDown aria-hidden /> : <FiChevronRight aria-hidden />}
        </button>
        {rep ? (
          <CoverArt
            track={rep}
            size={72}
            onClick={() => onShowCover(rep)}
            className="album-explorer-cover"
          />
        ) : null}
        <div className="album-explorer-meta" title="Drag album to queue or playlist">
          <h3 className="album-explorer-title">
            {album.title}
            {yearSuffix}
          </h3>
          <p className="album-explorer-artist">
            {artistSearchable ? (
              <ArtistSearchTerms
                artist={album.artist}
                onApplySearchTerm={onApplySearchTerm}
              />
            ) : (
              album.artist
            )}
          </p>
          <p className="album-explorer-count">
            {album.trackCount === 1 ? '1 track' : `${album.trackCount} tracks`}
          </p>
        </div>
        <div className="album-explorer-actions">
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
      {expanded ? (
        <ul id={tracksId} className="track-list album-explorer-tracks">
          {album.tracks.map((track, index) => {
            const rank = rankOffset + index;
            const selected = selectedTrackIds.has(track.id);
            const batchTrackIds = selected ? orderedSelectedTrackIds : [track.id];
            const batchDragging =
              activeTrackDragIds != null &&
              activeTrackDragIds.length > 1 &&
              selected &&
              activeTrackDragIds.includes(track.id);
            return (
              <DraggableTrackRow
                key={track.id}
                track={track}
                selected={selected}
                batchDragging={batchDragging}
                batchTrackIds={batchTrackIds}
                fetching={fetchingIds.has(track.id)}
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
                onToggleSelect={() => onToggleSelect(track, rank)}
                showTrackNo
              />
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}