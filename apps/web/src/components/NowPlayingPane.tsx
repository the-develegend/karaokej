import { useEffect, useMemo, useState } from 'react';
import type { ArtistBioDto, NowPlayingDto, TrackDto } from '@karaokej/shared';
import { api } from '../api';
import { isMovieTrack } from '../audio/resolveAudioSrc';
import { formatDuration, formatMovieLanguage } from '../format';
import { biographyParagraphs } from '../biography/biographyParagraphs';
import { lyricWindow } from '../lyrics/lyricWindow';
import { usePlaybackClock, useSession } from '../session/SessionProvider';
import { CoverPlaceholder } from './CoverPlaceholder';
import {
  PaneAccordionTrigger,
  paneAccordionClass,
  useWorkspaceAccordion,
} from './WorkspaceAccordion';
import { ProcessingText } from './ProcessingText';
import { formatRatingLabel } from './starRatingDisplay';

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) {
    return null;
  }
  return (
    <div className="now-playing-fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function NowPlayingArtwork({
  track,
  info,
}: {
  track: TrackDto;
  info: NowPlayingDto | null;
}) {
  const [failed, setFailed] = useState(false);
  const url = info?.artworkUrl ?? null;

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    return (
      <CoverPlaceholder
        seed={track.coverGroup ?? track.relativePath}
        size={280}
        className="now-playing-art"
      />
    );
  }

  return (
    <img
      className={`now-playing-art now-playing-art-${info?.artworkKind ?? 'cover'}`}
      src={url}
      alt=""
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

export function NowPlayingPane() {
  const accordion = useWorkspaceAccordion();
  const paneOpen = accordion.isOpen('nowPlaying');
  const { state, lyrics } = useSession();
  const { positionMs } = usePlaybackClock();
  const track = state.playback.currentTrack;
  const [info, setInfo] = useState<NowPlayingDto | null>(null);
  const [bio, setBio] = useState<ArtistBioDto | null>(null);
  const [bioLoading, setBioLoading] = useState(false);
  const [bioError, setBioError] = useState<string | null>(null);

  useEffect(() => {
    if (!track) {
      setInfo(null);
      return;
    }
    let cancelled = false;
    setInfo(null);
    void api
      .nowPlaying(track.id)
      .then((result) => {
        if (!cancelled) {
          setInfo(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setInfo(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [track?.id, track?.coverVersion, track?.coverStatus]);

  useEffect(() => {
    if (!track || isMovieTrack(track)) {
      setBio(null);
      setBioLoading(false);
      setBioError(null);
      return;
    }
    let cancelled = false;
    setBio(null);
    setBioLoading(true);
    setBioError(null);
    void api
      .trackArtistBio(track.id)
      .then((result) => {
        if (!cancelled) {
          setBio(result);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBioError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setBioLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [track?.id]);

  const windowLines = useMemo(
    () => lyricWindow(lyrics?.lines ?? [], positionMs),
    [lyrics, positionMs],
  );

  const movie = track ? isMovieTrack(track) : false;
  const plot = info?.plot ?? track?.plot ?? null;
  const review = info?.albumReview ?? null;
  const ratingLabel =
    track?.rating != null && track.rating > 0 ? formatRatingLabel(track.rating) : null;

  return (
    <aside className={`now-playing-pane${paneAccordionClass('nowPlaying', accordion)}`}>
      <div className="now-playing-pane-toolbar">
        <PaneAccordionTrigger pane="nowPlaying">
          <h2>Now Playing</h2>
        </PaneAccordionTrigger>
      </div>
      {paneOpen && (
        <div className="now-playing-pane-scroll">
          {!track ? (
            <p className="empty">Nothing playing</p>
          ) : (
            <>
              <div className="now-playing-art-wrap">
                <NowPlayingArtwork track={track} info={info} />
              </div>
              <h3 className="now-playing-title">{track.title}</h3>
              {movie ? (
                <p className="now-playing-subtitle">
                  {[
                    track.year != null ? String(track.year) : null,
                    track.genres.slice(0, 3).join(', ') || null,
                    formatMovieLanguage(track.language),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              ) : (
                <p className="now-playing-subtitle">
                  {[track.artist, track.album].filter(Boolean).join(' · ')}
                </p>
              )}
              <dl className="now-playing-facts">
                {movie ? (
                  <>
                    <Fact label="Year" value={track.year != null ? String(track.year) : null} />
                    <Fact
                      label="Genres"
                      value={track.genres.length > 0 ? track.genres.join(', ') : null}
                    />
                    <Fact label="Rating" value={ratingLabel} />
                    <Fact label="Duration" value={formatDuration(track.durationMs)} />
                    <Fact label="Language" value={formatMovieLanguage(track.language)} />
                  </>
                ) : (
                  <>
                    <Fact label="Artist" value={track.artist} />
                    <Fact label="Album" value={track.album} />
                    <Fact label="Album artist" value={track.albumArtist} />
                    <Fact
                      label="Track"
                      value={track.trackNo != null ? String(track.trackNo) : null}
                    />
                    <Fact label="Year" value={track.year != null ? String(track.year) : null} />
                    <Fact
                      label="Genres"
                      value={track.genres.length > 0 ? track.genres.join(', ') : null}
                    />
                    <Fact label="Duration" value={formatDuration(track.durationMs)} />
                    <Fact label="Format" value={track.format.toUpperCase()} />
                    <Fact label="Rating" value={ratingLabel} />
                    <Fact
                      label="Tags"
                      value={track.tags.length > 0 ? track.tags.join(', ') : null}
                    />
                  </>
                )}
              </dl>
              {movie && plot ? (
                <section className="now-playing-copy">
                  <h4>Plot</h4>
                  <p>{plot}</p>
                </section>
              ) : null}
              {!movie && review ? (
                <section className="now-playing-copy">
                  <h4>Album review</h4>
                  <p>{review}</p>
                </section>
              ) : null}
              {!movie ? (
                <section className="now-playing-copy">
                  <h4>Biography</h4>
                  {bioLoading ? (
                    <ProcessingText>Fetching biography…</ProcessingText>
                  ) : bioError ? (
                    <p className="now-playing-muted">{bioError}</p>
                  ) : bio?.status === 'ready' && bio.biography ? (
                    biographyParagraphs(bio.biography).map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))
                  ) : (
                    <p className="now-playing-muted">No biography available.</p>
                  )}
                </section>
              ) : null}
              {!movie ? (
                <section className="now-playing-lyrics">
                  <h4>Lyrics</h4>
                  {windowLines.previous || windowLines.current || windowLines.next ? (
                    <>
                      {windowLines.previous ? (
                        <p className="now-playing-lyric is-adjacent">{windowLines.previous}</p>
                      ) : null}
                      {windowLines.current ? (
                        <p className="now-playing-lyric is-current">{windowLines.current}</p>
                      ) : null}
                      {windowLines.next ? (
                        <p className="now-playing-lyric is-adjacent">{windowLines.next}</p>
                      ) : null}
                    </>
                  ) : (
                    <p className="now-playing-muted">No lyrics available.</p>
                  )}
                </section>
              ) : null}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
