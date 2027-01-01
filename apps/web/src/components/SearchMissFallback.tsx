import { useEffect, useState } from 'react';
import { FiChevronDown, FiPlay } from 'react-icons/fi';
import {
  TrackDto,
  YoutubeSearchHitDto,
  buildPlatformSearchUrls,
} from '@karaokej/shared';
import { api } from '../api';
import { formatDuration } from '../format';
import { ProcessingText } from './ProcessingText';

interface SearchMissFallbackProps {
  query: string;
  hasLibraryMatches?: boolean;
  ytdlpAvailable: boolean;
  ytsaverAvailable: boolean;
  downloadRunning: boolean;
  downloadMessage: string | null;
  onTrackDownloaded: (track: TrackDto) => void;
}

type SearchPhase = 'idle' | 'searching' | 'done';

export function SearchMissFallback({
  query,
  hasLibraryMatches = false,
  ytdlpAvailable,
  ytsaverAvailable,
  downloadRunning,
  downloadMessage,
  onTrackDownloaded,
}: SearchMissFallbackProps) {
  const urls = buildPlatformSearchUrls(query);
  const [copied, setCopied] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [searchPhase, setSearchPhase] = useState<SearchPhase>('idle');
  const [hits, setHits] = useState<YoutubeSearchHitDto[]>([]);
  const miss = !hasLibraryMatches;
  const [detailsOpen, setDetailsOpen] = useState(miss);

  const copyYoutubeSearch = async () => {
    try {
      await navigator.clipboard.writeText(urls.youtube);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setLaunchError('Could not copy to clipboard');
    }
  };

  const openYtsaver = async () => {
    setLaunchError(null);
    setLaunching(true);
    try {
      await api.launchYtsaver();
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : String(err));
    } finally {
      setLaunching(false);
    }
  };

  useEffect(() => {
    setDetailsOpen(miss);
    setCopied(false);
    setLaunchError(null);
    setDownloadError(null);
    setSearchError(null);
    setHits([]);
    setSearchPhase('idle');
  }, [query, miss]);

  const shouldSearchYoutube = ytdlpAvailable && (miss || detailsOpen);

  useEffect(() => {
    if (!shouldSearchYoutube) {
      return;
    }
    let cancelled = false;
    setSearchError(null);
    setSearchPhase('searching');
    void (async () => {
      try {
        const result = await api.searchYoutube(query);
        if (cancelled) {
          return;
        }
        setHits(result.hits);
        setSearchPhase('done');
      } catch (err) {
        if (cancelled) {
          return;
        }
        setHits([]);
        setSearchPhase('done');
        setSearchError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shouldSearchYoutube, query]);

  const downloadHit = async (hit: YoutubeSearchHitDto) => {
    setDownloadError(null);
    setDownloadingId(hit.id);
    try {
      const { track } = await api.downloadYoutube(hit.id);
      onTrackDownloaded(track);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloadingId(null);
    }
  };

  const showYtsaverFallback =
    !ytdlpAvailable || Boolean(downloadError) || Boolean(searchError);

  return (
    <div className="search-miss-fallback">
      <details
        className="search-miss-details"
        open={detailsOpen}
        onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
      >
        <summary className="search-miss-summary">
          <span className="search-miss-lead">
            {hasLibraryMatches ? (
              <>
                Not the right recording? Search external sources for{' '}
                <strong>{query}</strong>.
              </>
            ) : (
              <>
                No library match for <strong>{query}</strong>. Let&apos;s see if
                we can get it from YouTube:
              </>
            )}
          </span>
          <FiChevronDown className="search-miss-chevron" aria-hidden />
        </summary>

        <div className="search-miss-body">
          <section className="search-miss-section search-miss-download">
            {searchPhase === 'searching' ? (
              <p className="search-miss-hint">
                <ProcessingText>Searching YouTube...</ProcessingText>
              </p>
            ) : null}
            {!ytdlpAvailable ? (
              <p className="search-miss-hint">
                yt-dlp is not available on this host. Set its path in{' '}
                <a href="/settings">Settings</a> or <code>YTDLP_PATH</code> in .env.
              </p>
            ) : null}
            {downloadRunning && downloadMessage ? (
              <p className="search-miss-hint">
                <ProcessingText>{downloadMessage}</ProcessingText>
              </p>
            ) : null}
            {searchError && <p className="search-miss-error">{searchError}</p>}
            {downloadError && <p className="search-miss-error">{downloadError}</p>}
            {searchPhase === 'done' && hits.length === 0 && !searchError ? (
              <p className="search-miss-hint">No YouTube results found.</p>
            ) : null}
            {hits.length > 0 ? (
              <ul className="search-miss-hit-list">
                {hits.map((hit) => {
                  const meta = [
                    hit.uploader,
                    hit.durationMs != null ? formatDuration(hit.durationMs) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const busy =
                    downloadRunning ||
                    downloadingId === hit.id ||
                    downloadingId != null;
                  return (
                    <li key={hit.id} className="search-miss-hit">
                      <div className="search-miss-hit-text">
                        <div className="search-miss-hit-title">{hit.title}</div>
                        {meta ? (
                          <div className="search-miss-hit-meta">{meta}</div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className={`icon-btn${
                          downloadingId === hit.id ? ' play-live' : ''
                        }`}
                        disabled={busy}
                        title={`Play ${hit.title}`}
                        aria-label={`Play ${hit.title}`}
                        onClick={() => void downloadHit(hit)}
                      >
                        <FiPlay aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>

          <section className="search-miss-section">
            <h3 className="search-miss-heading">Search and play on another platform</h3>
            <div className="search-miss-actions">
              <a
                className="search-miss-btn"
                href={urls.youtube}
                target="_blank"
                rel="noreferrer"
              >
                YouTube
              </a>
              <a
                className="search-miss-btn"
                href={urls.spotify}
                target="_blank"
                rel="noreferrer"
              >
                Spotify
              </a>
              <a
                className="search-miss-btn"
                href={urls.vimeo}
                target="_blank"
                rel="noreferrer"
              >
                Vimeo
              </a>
            </div>
          </section>

          {showYtsaverFallback ? (
            <section className="search-miss-section search-miss-ytsaver">
              <h3 className="search-miss-heading">YT Saver fallback</h3>
              <p className="search-miss-copy">
                Open a YouTube result, copy that video&apos;s URL, paste it into YT Saver,
                then scan the library to add the file.
              </p>
              <div className="search-miss-actions">
                <button type="button" onClick={() => void copyYoutubeSearch()}>
                  {copied ? 'Copied' : 'Copy YouTube search link'}
                </button>
                <button
                  type="button"
                  disabled={!ytsaverAvailable || launching}
                  title={
                    ytsaverAvailable
                      ? 'Launch YT Saver on the Karaokej host'
                      : 'YT Saver was not found on the server'
                  }
                  onClick={() => void openYtsaver()}
                >
                  {launching ? <ProcessingText>Opening…</ProcessingText> : 'Open YT Saver'}
                </button>
              </div>
              {!ytsaverAvailable && (
                <p className="search-miss-hint">
                  YT Saver is not available on this host. Set its path in{' '}
                  <a href="/settings">Settings</a> or <code>YTSAVER_PATH</code> in .env.
                </p>
              )}
              {launchError && <p className="search-miss-error">{launchError}</p>}
            </section>
          ) : null}
        </div>
      </details>
    </div>
  );
}
