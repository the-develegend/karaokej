import { TrackDto } from '@karaokej/shared';
import { ModalDialog } from './ModalDialog';

interface ExistingLyricsModalProps {
  open: boolean;
  track: TrackDto | null;
  onSearchLyrics: () => void;
  onClose: () => void;
}

export function ExistingLyricsModal({
  open,
  track,
  onSearchLyrics,
  onClose,
}: ExistingLyricsModalProps) {
  const trackLabel = track
    ? [track.artist, track.title].filter(Boolean).join(' — ')
    : '';

  return (
    <ModalDialog open={open} title="Lyrics already saved" onClose={onClose}>
      <div className="modal-body">
        <p>
          There are already lyrics for <strong>{trackLabel}</strong>. If they are
          wrong, you can replace them with a new lyrics search.
        </p>
      </div>
      <div className="modal-actions">
        <button type="button" onClick={onClose}>
          Keep current lyrics
        </button>
        <button type="button" className="modal-primary" onClick={onSearchLyrics}>
          Search for replacement
        </button>
      </div>
    </ModalDialog>
  );
}
