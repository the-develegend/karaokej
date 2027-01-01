import { AlbumDto, TrackDto } from '@karaokej/shared';
import { DraggableTrackRow } from './DraggableTrackRow';
import { ExplorerLayout } from '../explorer/explorerLayout';

interface AlbumExplorerTrackListProps {
  album: AlbumDto;
  tracksId: string;
  rankOffset: number;
  layout?: ExplorerLayout;
  selectedTrackIds: Set<number>;
  orderedSelectedTrackIds: number[];
  activeTrackDragIds: number[] | null;
  fetchingIds: Set<number>;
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

export function AlbumExplorerTrackList({
  album,
  tracksId,
  rankOffset,
  layout = 'list',
  selectedTrackIds,
  orderedSelectedTrackIds,
  activeTrackDragIds,
  fetchingIds,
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
}: AlbumExplorerTrackListProps) {
  return (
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
            layout={layout}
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
  );
}