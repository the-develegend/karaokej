import { useEffect, useState } from 'react';
import { tagKey } from '@karaokej/shared';
import { api } from '../api';
import { formatMovieLanguage } from '../format';
import { Modal } from './Modal';
import { StarRating } from './StarRating';

export interface LibraryFiltersDraft {
  minRating: number;
  hideDuplicates: boolean;
  tags: string[];
  languages: string[];
}

interface LibraryFiltersModalProps {
  open: boolean;
  draft: LibraryFiltersDraft;
  onDraftChange: (draft: LibraryFiltersDraft) => void;
  onApply: () => void;
  onCancel: () => void;
  closeOnBackdropClick?: boolean;
  variant?: 'library' | 'movies';
}

export function LibraryFiltersModal({
  open,
  draft,
  onDraftChange,
  onApply,
  onCancel,
  closeOnBackdropClick,
  variant = 'library',
}: LibraryFiltersModalProps) {
  const movies = variant === 'movies';
  const [catalog, setCatalog] = useState<string[]>([]);
  const [tagQuery, setTagQuery] = useState('');
  const [languageCatalog, setLanguageCatalog] = useState<string[]>([]);
  const [languageQuery, setLanguageQuery] = useState('');
  const [languageOpen, setLanguageOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setTagQuery('');
      setLanguageQuery('');
      setLanguageOpen(false);
      return;
    }
    let cancelled = false;
    void api.tags().then((list) => {
      if (!cancelled) {
        setCatalog(list.tags.map((tag) => tag.name));
      }
    }).catch(() => {
      /* autocomplete stays empty */
    });
    if (movies) {
      void api.movieLanguages().then((list) => {
        if (!cancelled) {
          setLanguageCatalog(list.languages);
        }
      }).catch(() => {
        /* autocomplete stays empty */
      });
    }
    return () => {
      cancelled = true;
    };
  }, [open, movies]);

  const needle = tagQuery.trim().toLowerCase();
  const suggestions = needle
    ? catalog
        .filter(
          (name) =>
            name.toLowerCase().startsWith(needle) &&
            !draft.tags.some((chosen) => tagKey(chosen) === tagKey(name)),
        )
        .slice(0, 8)
    : [];

  const addTag = (name: string) => {
    onDraftChange({ ...draft, tags: [...draft.tags, name] });
    setTagQuery('');
  };

  const languageNeedle = languageQuery.trim().toLowerCase();
  const languageSuggestions = languageNeedle
    ? languageCatalog
        .filter((code) => {
          if (draft.languages.includes(code)) {
            return false;
          }
          const label = formatMovieLanguage(code) ?? code;
          return (
            code.toLowerCase().startsWith(languageNeedle) ||
            label.toLowerCase().startsWith(languageNeedle)
          );
        })
        .slice(0, 8)
    : languageCatalog.filter((code) => !draft.languages.includes(code)).slice(0, 8);

  const addLanguage = (code: string) => {
    onDraftChange({ ...draft, languages: [...draft.languages, code] });
    setLanguageQuery('');
  };

  return (
    <Modal
      open={open}
      title="Filters"
      confirmLabel="Apply"
      cancelLabel="Cancel"
      onConfirm={() => onApply()}
      onCancel={onCancel}
      closeOnBackdropClick={closeOnBackdropClick}
    >
      <div className="filters-modal">
        <div className="filters-modal-row filters-modal-tags">
          <div>
            <span className="filters-modal-label">Tags</span>
            <p className="filters-modal-help">
              {movies
                ? 'A movie matches when it has every chosen tag.'
                : 'A song matches when it has every chosen tag.'}
            </p>
          </div>
          <div className="tag-filter">
            {draft.tags.length > 0 ? (
              <ul className="tag-filter-chips">
                {draft.tags.map((name) => (
                  <li key={tagKey(name)}>
                    <button
                      type="button"
                      onClick={() =>
                        onDraftChange({
                          ...draft,
                          tags: draft.tags.filter((item) => tagKey(item) !== tagKey(name)),
                        })
                      }
                    >
                      {name} <span aria-hidden>×</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <input
              type="text"
              value={tagQuery}
              autoComplete="off"
              aria-label="Filter by tag"
              placeholder="Type a tag"
              onChange={(event) => setTagQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Backspace' && tagQuery === '' && draft.tags.length > 0) {
                  onDraftChange({ ...draft, tags: draft.tags.slice(0, -1) });
                }
                if (event.key === 'Enter' && suggestions[0]) {
                  event.preventDefault();
                  addTag(suggestions[0]);
                }
              }}
            />
            {suggestions.length > 0 ? (
              <ul className="tag-filter-suggestions" role="listbox">
                {suggestions.map((name) => (
                  <li key={tagKey(name)}>
                    <button type="button" onClick={() => addTag(name)}>
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
        {movies ? (
          <div className="filters-modal-row filters-modal-tags">
            <div>
              <span className="filters-modal-label">Language</span>
              <p className="filters-modal-help">
                A movie matches when it has any chosen language.
              </p>
            </div>
            <div className="tag-filter">
              {draft.languages.length > 0 ? (
                <ul className="tag-filter-chips">
                  {draft.languages.map((code) => (
                    <li key={code}>
                      <button
                        type="button"
                        onClick={() =>
                          onDraftChange({
                            ...draft,
                            languages: draft.languages.filter((item) => item !== code),
                          })
                        }
                      >
                        {formatMovieLanguage(code) ?? code} <span aria-hidden>×</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <input
                type="text"
                value={languageQuery}
                autoComplete="off"
                aria-label="Filter by language"
                placeholder="Type a language"
                onChange={(event) => setLanguageQuery(event.target.value)}
                onFocus={() => setLanguageOpen(true)}
                onBlur={() => {
                  window.setTimeout(() => setLanguageOpen(false), 120);
                }}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Backspace' &&
                    languageQuery === '' &&
                    draft.languages.length > 0
                  ) {
                    onDraftChange({
                      ...draft,
                      languages: draft.languages.slice(0, -1),
                    });
                  }
                  if (event.key === 'Enter' && languageSuggestions[0]) {
                    event.preventDefault();
                    addLanguage(languageSuggestions[0]);
                  }
                }}
              />
              {languageOpen && languageSuggestions.length > 0 ? (
                <ul className="tag-filter-suggestions" role="listbox">
                  {languageSuggestions.map((code) => (
                    <li key={code}>
                      <button type="button" onClick={() => addLanguage(code)}>
                        {formatMovieLanguage(code) ?? code}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        ) : null}
        <label className="filters-modal-row">
          <span className="filters-modal-label">Minimum rating</span>
          <StarRating
            value={draft.minRating}
            alwaysExpanded
            compact
            ariaLabel="Minimum rating"
            onConfirm={(rating) =>
              onDraftChange({ ...draft, minRating: rating })
            }
          />
        </label>
        <div className="filters-modal-row filters-modal-toggle-row">
          <div>
            <span className="filters-modal-label">Hide duplicate formats</span>
            <p className="filters-modal-help">
              {movies
                ? 'Keeps one copy when title and length match.'
                : 'Keeps one file when artist, title, and length match (for example mp3 and opus).'}
            </p>
          </div>
          <button
            type="button"
            className="filter-toggle"
            aria-pressed={draft.hideDuplicates}
            onClick={() =>
              onDraftChange({
                ...draft,
                hideDuplicates: !draft.hideDuplicates,
              })
            }
          >
            {draft.hideDuplicates ? 'On' : 'Off'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function activeFilterCount(filters: LibraryFiltersDraft): number {
  let count = 0;
  if (filters.minRating > 0) {
    count += 1;
  }
  if (filters.hideDuplicates) {
    count += 1;
  }
  count += filters.tags.length;
  count += filters.languages.length;
  return count;
}

export function filtersButtonLabel(count: number): string {
  if (count === 0) {
    return 'Filters';
  }
  if (count === 1) {
    return '1 Filter';
  }
  return `${count} Filters`;
}
