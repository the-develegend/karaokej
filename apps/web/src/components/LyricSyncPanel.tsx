import { formatLyricOffset } from '../lyrics/lyricOffset';

interface Props {
  offsetMs: number;
  onEarlier: () => void;
  onReset: () => void;
  onLater: () => void;
}

export function LyricSyncPanel({
  offsetMs,
  onEarlier,
  onReset,
  onLater,
}: Props) {
  return (
    <section className="lyric-sync-panel" aria-label="Lyric timing">
      <div className="lyric-sync-panel-copy">
        <h2 className="lyric-sync-panel-title">Lyric timing</h2>
        <p className="lyric-sync-panel-offset" aria-live="polite">
          {formatLyricOffset(offsetMs)}
        </p>
      </div>
      <div className="lyric-sync-panel-actions">
        <button
          type="button"
          onClick={onEarlier}
          aria-label="Show lyrics 0.5 seconds earlier"
        >
          −0.5 seconds
        </button>
        <button
          type="button"
          className="secondary"
          onClick={onReset}
          disabled={offsetMs === 0}
        >
          Reset
        </button>
        <button
          type="button"
          onClick={onLater}
          aria-label="Show lyrics 0.5 seconds later"
        >
          +0.5 seconds
        </button>
      </div>
    </section>
  );
}
