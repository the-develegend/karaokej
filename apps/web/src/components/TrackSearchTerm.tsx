import { Fragment, KeyboardEvent, PointerEvent } from 'react';
import { artistSearchSeparators, artistSearchTerms } from '../format';

interface TrackSearchTermProps {
  term: string;
  onApplySearchTerm: (term: string) => void;
}

export function TrackSearchTerm({ term, onApplySearchTerm }: TrackSearchTermProps) {
  const stopDrag = (event: PointerEvent<HTMLSpanElement>) => {
    event.stopPropagation();
  };

  const apply = (detail = 1) => {
    if (detail > 1) {
      return;
    }
    onApplySearchTerm(term);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      apply();
    }
  };

  return (
    <span
      role="button"
      tabIndex={0}
      className="track-search-term"
      title="Use as search term"
      onPointerDown={stopDrag}
      onClick={(event) => apply(event.detail)}
      onKeyDown={onKeyDown}
    >
      {term}
    </span>
  );
}

interface ArtistSearchTermsProps {
  artist: string;
  onApplySearchTerm: (term: string) => void;
}

export function ArtistSearchTerms({ artist, onApplySearchTerm }: ArtistSearchTermsProps) {
  const terms = artistSearchTerms(artist);
  if (terms.length === 1) {
    return (
      <TrackSearchTerm term={terms[0]!} onApplySearchTerm={onApplySearchTerm} />
    );
  }
  const separators = artistSearchSeparators(artist);
  return (
    <>
      {terms.map((term, index) => (
        <Fragment key={`${index}-${term}`}>
          {index > 0 ? separators[index - 1] : null}
          <TrackSearchTerm term={term} onApplySearchTerm={onApplySearchTerm} />
        </Fragment>
      ))}
    </>
  );
}
