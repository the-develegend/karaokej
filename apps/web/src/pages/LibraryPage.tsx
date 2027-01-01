import {
  FormEvent,
  memo,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FiArrowLeft,
  FiChevronLeft,
  FiChevronRight,
  FiChevronsLeft,
  FiChevronsRight,
  FiGrid,
  FiList,
  FiPlay,
  FiPlus,
  FiX,
} from 'react-icons/fi';
import { LuDices, LuHistory } from 'react-icons/lu';
import {
  AlbumDto,
  AlbumSort,
  InvalidLibraryPathDto,
  LibrarySort,
  LibraryStatusDto,
  parseAlbumSort,
  parseLibrarySort,
  PlaylistDetailDto,
  PlaylistQueueMode,
  PlaylistSummaryDto,
  ScanIssueDto,
  TrackDto,
  MediaKind,
} from '@karaokej/shared';
import { api, ApiError } from '../api';
import { AlbumExplorerGrid } from '../components/AlbumExplorerGrid';
import { AlbumExplorerSection } from '../components/AlbumExplorerSection';
import {
  ExplorerLayout,
  ExplorerLayouts,
  explorerPageSize,
  readExplorerLayouts,
  remapExplorerPage,
  writeExplorerLayout,
} from '../explorer/explorerLayout';
import { DraggableTrackRow } from '../components/DraggableTrackRow';
import { explorerAlbumKey } from '../explorer/explorerAlbumKey';
import {
  activeFilterCount,
  filtersButtonLabel,
  LibraryFiltersDraft,
  LibraryFiltersModal,
} from '../components/LibraryFiltersModal';
import { ClearQueueModal } from '../components/ClearQueueModal';
import { CoverArtModal } from '../components/CoverArtModal';
import { Modal } from '../components/Modal';
import { AppTopbar } from '../components/AppTopbar';
import { PlayerBar } from '../components/PlayerBar';
import { PlayPlaylistModal } from '../components/PlayPlaylistModal';
import { PlayTrackModal } from '../components/PlayTrackModal';
import { ScanModal } from '../components/ScanModal';
import { ScanIssuesModal } from '../components/ScanIssuesModal';
import { LyricSearchModal } from '../components/LyricSearchModal';
import { TrackMetadataModal } from '../components/TrackMetadataModal';
import { TagImportModal } from '../components/TagImportModal';
import { TagPickerModal } from '../components/TagPickerModal';
import { SearchHistoryModal } from '../components/SearchHistoryModal';
import { SearchMissFallback } from '../components/SearchMissFallback';
import { WorkspaceDnd } from '../components/WorkspaceDnd';
import {
  PaneAccordionTrigger,
  paneAccordionClass,
  useWorkspaceAccordion,
} from '../components/WorkspaceAccordion';
import {
  addSearchHistoryTerm,
  clearSearchHistory,
  previousSearchTerm,
  readSearchHistory,
} from '../searchHistory';
import { MODAL_IDS } from '../modals/dismissedModals';
import { useConfirmModal } from '../modals/useConfirmModal';
import { useSession } from '../session/SessionProvider';

const LIBRARY_SORT_KEY = 'karaokej.librarySort';
const EXPLORER_VIEW_KEY = 'karaokej.explorerView';
const ALBUM_SORT_KEY = 'karaokej.albumSort';
const ALBUM_PAGE_KEY = 'karaokej.albumPage';

type ExplorerView = 'tracks' | 'albums' | 'movies';

function readStoredSort(): LibrarySort {
  try {
    return parseLibrarySort(sessionStorage.getItem(LIBRARY_SORT_KEY));
  } catch {
    return 'relevance';
  }
}

function readStoredExplorerView(): ExplorerView {
  try {
    const value = sessionStorage.getItem(EXPLORER_VIEW_KEY);
    if (value === 'albums' || value === 'movies') {
      return value;
    }
    return 'tracks';
  } catch {
    return 'tracks';
  }
}

function readStoredAlbumSort(): AlbumSort {
  try {
    return parseAlbumSort(sessionStorage.getItem(ALBUM_SORT_KEY));
  } catch {
    return 'album';
  }
}

function readStoredAlbumPage(): number {
  try {
    const value = Number(sessionStorage.getItem(ALBUM_PAGE_KEY));
    return Number.isFinite(value) && value >= 1 ? value : 1;
  } catch {
    return 1;
  }
}

export const LibraryPage = memo(function LibraryPage() {
  const { state, isPlayer, clientId } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const confirmModal = useConfirmModal();
  const resetViewRef = useRef<(() => void) | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<LibrarySort>(readStoredSort);
  const [explorerView, setExplorerView] = useState<ExplorerView>(readStoredExplorerView);
  const [albumSort, setAlbumSort] = useState<AlbumSort>(readStoredAlbumSort);
  const [albumPage, setAlbumPage] = useState(readStoredAlbumPage);
  const [moviePage, setMoviePage] = useState(1);
  const [albums, setAlbums] = useState<AlbumDto[]>([]);
  const [albumTotal, setAlbumTotal] = useState(0);
  const libraryScrollRef = useRef<HTMLDivElement>(null);
  const [scrollToAlbumKey, setScrollToAlbumKey] = useState<string | null>(null);
  const [expandedAlbumKeys, setExpandedAlbumKeys] = useState<Set<string>>(new Set());
  const [inputValue, setInputValue] = useState('');
  const [searchHistory, setSearchHistory] = useState(() => readSearchHistory());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyCursor, setHistoryCursor] = useState<number | null>(null);
  const skipHistoryRecordRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(1);
  const [fetchingIds, setFetchingIds] = useState<Set<number>>(new Set());
  const [tracks, setTracks] = useState<TrackDto[]>([]);
  const [tracksReadyForQuery, setTracksReadyForQuery] = useState<string | null>(
    null,
  );
  const [total, setTotal] = useState(0);
  const [movies, setMovies] = useState<TrackDto[]>([]);
  const [movieTotal, setMovieTotal] = useState(0);
  const [status, setStatus] = useState<LibraryStatusDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [minRating, setMinRating] = useState(0);
  const [hideDuplicates, setHideDuplicates] = useState(false);
  const [tagNames, setTagNames] = useState<string[]>([]);
  const [movieMinRating, setMovieMinRating] = useState(0);
  const [movieHideDuplicates, setMovieHideDuplicates] = useState(false);
  const [movieTagNames, setMovieTagNames] = useState<string[]>([]);
  const [movieLanguages, setMovieLanguages] = useState<string[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filtersDraft, setFiltersDraft] = useState<LibraryFiltersDraft>({
    minRating: 0,
    hideDuplicates: false,
    tags: [],
    languages: [],
  });
  const [tagTrack, setTagTrack] = useState<TrackDto | null>(null);
  const [importTagNames, setImportTagNames] = useState<string[]>([]);
  const [playlistSummaries, setPlaylistSummaries] = useState<PlaylistSummaryDto[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<number | null>(null);
  const [playlistDetail, setPlaylistDetail] = useState<PlaylistDetailDto | null>(null);
  const [playModalPlaylistId, setPlayModalPlaylistId] = useState<number | null>(null);
  const [playModalTrack, setPlayModalTrack] = useState<TrackDto | null>(null);
  const [playModalPageTracks, setPlayModalPageTracks] = useState<TrackDto[] | null>(
    null,
  );
  const [revealQueueItemId, setRevealQueueItemId] = useState<number | null>(null);
  const clearRevealQueueItem = useCallback(() => {
    setRevealQueueItemId(null);
  }, []);
  const [clearQueueModalOpen, setClearQueueModalOpen] = useState(false);
  const [scanIssues, setScanIssues] = useState<ScanIssueDto[]>([]);
  const [scanIssuesOpen, setScanIssuesOpen] = useState(false);
  const [lyricSearchTrack, setLyricSearchTrack] = useState<TrackDto | null>(null);
  const [metadataTrack, setMetadataTrack] = useState<TrackDto | null>(null);
  const [removeStemTrack, setRemoveStemTrack] = useState<TrackDto | null>(null);
  const [deleteFileTrack, setDeleteFileTrack] = useState<TrackDto | null>(null);
  const [coverTrack, setCoverTrack] = useState<TrackDto | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanInvalidPaths, setScanInvalidPaths] = useState<
    InvalidLibraryPathDto[] | null
  >(null);
  const [pendingScanMediaKinds, setPendingScanMediaKinds] = useState<
    MediaKind[] | undefined
  >(undefined);
  const [explorerLayouts, setExplorerLayouts] = useState<ExplorerLayouts>(() =>
    readExplorerLayouts(),
  );
  const tracksLimit = explorerPageSize(explorerLayouts.tracks);
  const albumsLimit = explorerPageSize(explorerLayouts.albums);
  const moviesLimit = explorerPageSize(explorerLayouts.movies);
  const explorerListLimit =
    explorerView === 'albums'
      ? albumsLimit
      : explorerView === 'movies'
        ? moviesLimit
        : tracksLimit;
  const tracksLoadId = useRef(0);
  const albumsLoadId = useRef(0);
  const moviesLoadId = useRef(0);
  const albumPageTracks = useMemo(
    () => albums.flatMap((album) => album.tracks),
    [albums],
  );
  const explorerTracksForDnd =
    explorerView === 'albums'
      ? albumPageTracks
      : explorerView === 'movies'
        ? movies
        : tracks;
  const [selectedTracks, setSelectedTracks] = useState<
    Array<{ track: TrackDto; rank: number }>
  >([]);

  const selectedTrackIds = useMemo(
    () => new Set(selectedTracks.map((entry) => entry.track.id)),
    [selectedTracks],
  );

  const orderedSelectedTrackIds = useMemo(
    () =>
      [...selectedTracks]
        .sort((a, b) => a.rank - b.rank)
        .map((entry) => entry.track.id),
    [selectedTracks],
  );

  const toggleTrackSelection = useCallback((track: TrackDto, rank: number) => {
    setSelectedTracks((prev) => {
      const index = prev.findIndex((entry) => entry.track.id === track.id);
      if (index >= 0) {
        return prev.filter((entry) => entry.track.id !== track.id);
      }
      return [...prev, { track, rank }];
    });
  }, []);

  const clearExplorerSelection = useCallback(() => {
    setSelectedTracks([]);
  }, []);

  useEffect(() => {
    if (selectedTracks.length === 0) {
      return;
    }
    if (explorerView === 'movies') {
      const ids = movies.map((track) => track.id);
      setSelectedTracks((prev) => {
        const byId = new Map(prev.map((entry) => [entry.track.id, entry]));
        return ids
          .filter((id) => byId.has(id))
          .map((id, index) => {
            const entry = byId.get(id)!;
            return { track: entry.track, rank: index };
          });
      });
      return;
    }
    if (explorerView === 'albums') {
      const ids = albumPageTracks.map((track) => track.id);
      setSelectedTracks((prev) => {
        const byId = new Map(prev.map((entry) => [entry.track.id, entry]));
        return ids
          .filter((id) => byId.has(id))
          .map((id, index) => {
            const entry = byId.get(id)!;
            return { track: entry.track, rank: index };
          });
      });
      return;
    }
    void api
      .orderedTrackIds(query, minRating, hideDuplicates, tagNames, sort)
      .then(({ ids }) => {
        setSelectedTracks((prev) => {
          const byId = new Map(prev.map((entry) => [entry.track.id, entry]));
          return ids
            .filter((id) => byId.has(id))
            .map((id, index) => {
              const entry = byId.get(id)!;
              return { track: entry.track, rank: index };
            });
        });
      })
      .catch(() => {});
  }, [query, minRating, hideDuplicates, tagNames, sort, explorerView, albumPageTracks, movies]);

  useEffect(() => {
    if (searchParams.get('scan') !== '1') {
      return;
    }
    setScanOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('scan');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const loadTracks = async (
    q: string,
    p: number,
    pageLimit: number,
    rating = minRating,
    dedupe = hideDuplicates,
    tags = tagNames,
    librarySort = sort,
  ) => {
    const loadId = ++tracksLoadId.current;
    try {
      const result = await api.tracks(
        q,
        p,
        pageLimit,
        rating,
        dedupe,
        tags,
        librarySort,
      );
      if (loadId !== tracksLoadId.current) {
        return;
      }
      setTracks(result.items);
      setTotal(result.total);
      setTracksReadyForQuery(q);
      setError(null);
    } catch (err) {
      if (loadId !== tracksLoadId.current) {
        return;
      }
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const loadMovies = async (
    q: string,
    p: number,
    pageLimit: number,
    rating = movieMinRating,
    librarySort = sort,
    dedupe = movieHideDuplicates,
    tags = movieTagNames,
    languages = movieLanguages,
  ) => {
    const loadId = ++moviesLoadId.current;
    try {
      const result = await api.tracks(
        q,
        p,
        pageLimit,
        rating,
        dedupe,
        tags,
        librarySort,
        'movie',
        languages,
      );
      if (loadId !== moviesLoadId.current) {
        return;
      }
      setMovies(result.items);
      setMovieTotal(result.total);
      setError(null);
    } catch (err) {
      if (loadId !== moviesLoadId.current) {
        return;
      }
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const loadAlbums = async (
    q: string,
    p: number,
    pageLimit: number,
    rating = minRating,
    dedupe = hideDuplicates,
    tags = tagNames,
    nextAlbumSort = albumSort,
  ) => {
    const loadId = ++albumsLoadId.current;
    try {
      const result = await api.albums(
        q,
        p,
        pageLimit,
        rating,
        dedupe,
        tags,
        nextAlbumSort,
      );
      if (loadId !== albumsLoadId.current) {
        return;
      }
      setAlbums(result.items);
      setAlbumTotal(result.total);
      setError(null);
    } catch (err) {
      if (loadId !== albumsLoadId.current) {
        return;
      }
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const loadStatus = async () => {
    try {
      setStatus(await api.libraryStatus());
    } catch {
      /* websocket will still show jobs */
    }
  };

  useEffect(() => {
    void loadTracks(query, page, tracksLimit, minRating, hideDuplicates, tagNames, sort);
  }, [query, page, tracksLimit, minRating, hideDuplicates, tagNames, sort]);

  useEffect(() => {
    if (explorerView !== 'albums') {
      return;
    }
    void loadAlbums(
      query,
      albumPage,
      albumsLimit,
      minRating,
      hideDuplicates,
      tagNames,
      albumSort,
    );
  }, [
    query,
    albumPage,
    albumsLimit,
    minRating,
    hideDuplicates,
    tagNames,
    albumSort,
    explorerView,
  ]);

  useEffect(() => {
    if (explorerView !== 'movies') {
      return;
    }
    void loadMovies(
      query,
      moviePage,
      moviesLimit,
      movieMinRating,
      sort,
      movieHideDuplicates,
      movieTagNames,
      movieLanguages,
    );
  }, [
    query,
    moviePage,
    moviesLimit,
    movieMinRating,
    movieHideDuplicates,
    movieTagNames,
    movieLanguages,
    sort,
    explorerView,
  ]);

  useEffect(() => {
    if (!scrollToAlbumKey || albums.length === 0) {
      return;
    }
    const selector = `[data-album-key="${CSS.escape(scrollToAlbumKey)}"]`;
    document.querySelector(selector)?.scrollIntoView({ block: 'start' });
    setScrollToAlbumKey(null);
  }, [albums, scrollToAlbumKey]);

  const loadPlaylists = useCallback(async () => {
    try {
      const summaries = await api.playlists();
      setPlaylistSummaries(summaries);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const loadPlaylistDetail = useCallback(async (id: number) => {
    try {
      const detail = await api.playlist(id);
      setPlaylistDetail(detail);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadPlaylists();
  }, [loadPlaylists]);

  useEffect(() => {
    if (selectedPlaylistId != null) {
      void loadPlaylistDetail(selectedPlaylistId);
    } else {
      setPlaylistDetail(null);
    }
  }, [selectedPlaylistId, loadPlaylistDetail]);

  const prevScanRunning = useRef(false);
  const prevScanProgress = useRef({ current: 0, message: '' as string | null });
  const prevSeparationRunning = useRef(false);

  useEffect(() => {
    if (prevSeparationRunning.current && !state.jobs.separation.running) {
      void loadTracks(query, page, tracksLimit, minRating, hideDuplicates, tagNames);
    }
    prevSeparationRunning.current = state.jobs.separation.running;
  }, [
    state.jobs.separation.running,
    query,
    page,
    tracksLimit,
    minRating,
    hideDuplicates,
    tagNames,
  ]);

  useEffect(() => {
    if (prevScanRunning.current && !state.jobs.scan.running) {
      void loadTracks(query, page, tracksLimit, minRating, hideDuplicates, tagNames);
      void loadAlbums(
        query,
        albumPage,
        albumsLimit,
        minRating,
        hideDuplicates,
        tagNames,
      );
      void loadMovies(
        query,
        moviePage,
        moviesLimit,
        movieMinRating,
        sort,
        movieHideDuplicates,
        movieTagNames,
        movieLanguages,
      );
      if (selectedPlaylistId != null) {
        void loadPlaylistDetail(selectedPlaylistId);
      }
      const message = state.jobs.scan.message ?? '';
      const skipped =
        message.startsWith('Scan cancelled') ||
        message.startsWith('Scan interrupted') ||
        message.startsWith('Scan failed');
      if (!skipped) {
        void api.unmanagedTags().then((unmanaged) => {
          if (unmanaged.names.length > 0) {
            setImportTagNames(unmanaged.names);
          }
        }).catch(() => {
          /* the library list still reloads */
        });
      }
      void api.libraryStatus().then((next) => {
        setStatus(next);
        if (next.scanIssues.length > 0) {
          setScanIssues(next.scanIssues);
          setScanIssuesOpen(true);
        }
      }).catch(() => {
        /* status copy still updates from the existing effect */
      });
    }
    prevScanRunning.current = state.jobs.scan.running;
  }, [
    state.jobs.scan.running,
    query,
    page,
    tracksLimit,
    albumsLimit,
    moviesLimit,
    albumPage,
    minRating,
    hideDuplicates,
    tagNames,
    moviePage,
    movieMinRating,
    movieHideDuplicates,
    movieTagNames,
    movieLanguages,
    sort,
    selectedPlaylistId,
    loadPlaylistDetail,
  ]);

  useEffect(() => {
    if (!state.jobs.scan.running) {
      return;
    }
    const progress = {
      current: state.jobs.scan.current,
      message: state.jobs.scan.message,
    };
    const prev = prevScanProgress.current;
    if (progress.current === prev.current && progress.message === prev.message) {
      return;
    }
    prevScanProgress.current = progress;

    const timeout = window.setTimeout(() => {
      void loadTracks(query, page, tracksLimit, minRating, hideDuplicates, tagNames);
    }, 2000);
    return () => window.clearTimeout(timeout);
  }, [
    state.jobs.scan.running,
    state.jobs.scan.current,
    state.jobs.scan.message,
    query,
    page,
    tracksLimit,
    minRating,
    hideDuplicates,
    tagNames,
  ]);

  useEffect(() => {
    void loadStatus();
  }, [state.jobs.scan.running, state.jobs.lyricsFetch.running, state.jobs.scan.message]);

  const rememberSearch = (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) {
      return;
    }
    setSearchHistory(addSearchHistoryTerm(trimmed));
  };

  const applySearch = (term: string) => {
    if (term !== inputValue) {
      skipHistoryRecordRef.current = true;
    }
    setHistoryCursor(null);
    setInputValue(term);
    setQuery(term);
    setPage(1);
    setAlbumPage(1);
    setMoviePage(1);
    rememberSearch(term);
  };

  const previousHistorySearch = previousSearchTerm(
    searchHistory,
    inputValue,
    historyCursor,
  );

  const applyPreviousSearch = () => {
    if (!previousHistorySearch) {
      return;
    }
    skipHistoryRecordRef.current = true;
    setHistoryCursor(previousHistorySearch.cursor);
    setInputValue(previousHistorySearch.term);
    setQuery(previousHistorySearch.term);
    setPage(1);
    setMoviePage(1);
  };

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setQuery(inputValue);
      setPage(1);
      setAlbumPage(1);
      setMoviePage(1);
      if (skipHistoryRecordRef.current) {
        skipHistoryRecordRef.current = false;
        return;
      }
      rememberSearch(inputValue);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [inputValue]);

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    applySearch(inputValue);
  };

  const clearSearchInput = () => {
    skipHistoryRecordRef.current = false;
    setHistoryCursor(null);
    setInputValue('');
    setQuery('');
    setPage(1);
    setAlbumPage(1);
    setMoviePage(1);
    searchInputRef.current?.focus();
  };

  const resetSearch = () => {
    skipHistoryRecordRef.current = true;
    setHistoryCursor(null);
    setInputValue('');
    setQuery('');
    if (explorerView === 'movies') {
      setMovieMinRating(0);
      setMovieHideDuplicates(false);
      setMovieTagNames([]);
      setMovieLanguages([]);
    } else {
      setMinRating(0);
      setHideDuplicates(false);
      setTagNames([]);
    }
    setPage(1);
    setAlbumPage(1);
    setMoviePage(1);
  };

  const pickRandomArtist = async () => {
    try {
      const { artist } = await api.randomArtist(inputValue);
      applySearch(artist);
    } catch {
      /* no artists in library — leave search unchanged */
    }
  };

  const appliedFilters: LibraryFiltersDraft =
    explorerView === 'movies'
      ? {
          minRating: movieMinRating,
          hideDuplicates: movieHideDuplicates,
          tags: movieTagNames,
          languages: movieLanguages,
        }
      : { minRating, hideDuplicates, tags: tagNames, languages: [] };
  const filterCount = activeFilterCount(appliedFilters);
  const searchIsClear =
    inputValue === '' &&
    query === '' &&
    (explorerView === 'movies'
      ? movieMinRating === 0 &&
        movieHideDuplicates === false &&
        movieTagNames.length === 0 &&
        movieLanguages.length === 0
      : minRating === 0 && hideDuplicates === false && tagNames.length === 0);

  const changeSort = (next: LibrarySort) => {
    setSort(next);
    setPage(1);
    setMoviePage(1);
    try {
      sessionStorage.setItem(LIBRARY_SORT_KEY, next);
    } catch {
      /* private mode */
    }
  };

  const changeAlbumSort = (next: AlbumSort) => {
    setAlbumSort(next);
    setAlbumPage(1);
    try {
      sessionStorage.setItem(ALBUM_SORT_KEY, next);
    } catch {
      /* private mode */
    }
  };

  const changeExplorerView = (next: ExplorerView) => {
    setExplorerView(next);
    try {
      sessionStorage.setItem(EXPLORER_VIEW_KEY, next);
    } catch {
      /* private mode */
    }
  };

  const persistAlbumPage = (next: number) => {
    setAlbumPage(next);
    try {
      sessionStorage.setItem(ALBUM_PAGE_KEY, String(next));
    } catch {
      /* private mode */
    }
  };

  const changeExplorerLayout = (next: ExplorerLayout) => {
    const tab = explorerView;
    const current = explorerLayouts[tab];
    if (current === next) {
      return;
    }
    const oldLimit = explorerPageSize(current);
    const newLimit = explorerPageSize(next);
    if (oldLimit !== newLimit) {
      if (tab === 'tracks') {
        setPage(remapExplorerPage(page, oldLimit, newLimit));
      } else if (tab === 'movies') {
        setMoviePage(remapExplorerPage(moviePage, oldLimit, newLimit));
      } else {
        persistAlbumPage(remapExplorerPage(albumPage, oldLimit, newLimit));
      }
    }
    setExplorerLayouts((prev) => {
      const layouts = { ...prev, [tab]: next };
      writeExplorerLayout(tab, next);
      return layouts;
    });
  };

  const explorerLayout = explorerLayouts[explorerView];

  const openAlbumFromTrack = (track: TrackDto) => {
    const key = explorerAlbumKey(track);
    if (!key) {
      return;
    }
    changeExplorerView('albums');
    setExpandedAlbumKeys((prev) => new Set(prev).add(key));
    void (async () => {
      try {
        const located = await api.locateAlbum(
          key,
          query,
          albumsLimit,
          minRating,
          hideDuplicates,
          tagNames,
          albumSort,
        );
        persistAlbumPage(located.page);
        setScrollToAlbumKey(key);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const openFilters = () => {
    setFiltersDraft(appliedFilters);
    setFiltersOpen(true);
  };

  const applyFilters = () => {
    if (explorerView === 'movies') {
      setMovieMinRating(filtersDraft.minRating);
      setMovieHideDuplicates(filtersDraft.hideDuplicates);
      setMovieTagNames(filtersDraft.tags);
      setMovieLanguages(filtersDraft.languages);
    } else {
      setMinRating(filtersDraft.minRating);
      setHideDuplicates(filtersDraft.hideDuplicates);
      setTagNames(filtersDraft.tags);
    }
    setPage(1);
    setAlbumPage(1);
    setMoviePage(1);
    setFiltersOpen(false);
  };

  const patchExplorerTrack = (updated: TrackDto) => {
    setMovies((prev) =>
      prev.map((track) => (track.id === updated.id ? updated : track)),
    );
    setTracks((prev) =>
      prev.map((track) => (track.id === updated.id ? updated : track)),
    );
    setAlbums((prev) =>
      prev.map((album) => ({
        ...album,
        tracks: album.tracks.map((track) =>
          track.id === updated.id ? updated : track,
        ),
      })),
    );
  };

  const toggleSampleAccurateLoop = async (track: TrackDto) => {
    try {
      const updated = await api.setTrackLoopSettings(track.id, {
        sampleAccurateLoop: !track.sampleAccurateLoop,
      });
      patchExplorerTrack(updated);
      setPlaylistDetail((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.track.id === updated.id ? { ...item, track: updated } : item,
              ),
            }
          : prev,
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const setTrackRating = async (trackId: number, rating: number) => {
    try {
      const updated = await api.setTrackRating(trackId, rating);
      patchExplorerTrack(updated);
      if (minRating > 0 && (updated.rating ?? 0) < minRating) {
        await loadTracks(query, page, tracksLimit, minRating);
        await loadAlbums(query, albumPage, albumsLimit, minRating);
      }
      if (movieMinRating > 0 && (updated.rating ?? 0) < movieMinRating) {
        await loadMovies(query, moviePage, moviesLimit, movieMinRating);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const fetchTrackLyrics = async (trackId: number) => {
    const existing = tracks.find((item) => item.id === trackId);
    if (
      existing?.lyricStatus === 'not_found' ||
      existing?.lyricStatus === 'unavailable'
    ) {
      setLyricSearchTrack(existing);
      return;
    }

    setFetchingIds((prev) => new Set(prev).add(trackId));
    try {
      const updated = await api.fetchTrackLyrics(trackId);
      await loadTracks(query, page, tracksLimit);
      if (
        updated.lyricStatus !== 'present' &&
        updated.lyricStatus !== 'instrumental'
      ) {
        setLyricSearchTrack(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setFetchingIds((prev) => {
        const next = new Set(prev);
        next.delete(trackId);
        return next;
      });
    }
  };

  const runLibraryScan = async (
    acknowledgeInvalidRoots = false,
    mediaKinds?: MediaKind[],
  ) => {
    try {
      await api.scan({ acknowledgeInvalidRoots, mediaKinds });
      await loadStatus();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const body = err.body as { invalidLibraryPaths?: InvalidLibraryPathDto[] };
        const invalid = body.invalidLibraryPaths ?? [];
        if (invalid.length > 0) {
          setPendingScanMediaKinds(mediaKinds);
          setScanInvalidPaths(invalid);
          return;
        }
      }
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleScanClick = (mediaKinds?: MediaKind[]) => {
    if (state.jobs.scan.running) {
      void api.cancelScan();
      return;
    }
    const moviesOnly =
      mediaKinds?.length === 1 && mediaKinds[0] === 'movie';
    if (moviesOnly) {
      void runLibraryScan(false, mediaKinds);
      return;
    }
    confirmModal.request(MODAL_IDS.scanHelp, () =>
      void runLibraryScan(false, mediaKinds),
    );
  };

  const handleRefreshScanClick = () => {
    void api.refreshScan().then(() => loadStatus());
  };

  const handleFetchLyricsClick = () => {
    if (state.jobs.lyricsFetch.running) {
      void api.cancelFetchLyrics();
      return;
    }
    confirmModal.request(MODAL_IDS.lyricsHelp, () => api.fetchLyrics());
  };

  const handleCreateThumbnailsClick = () => {
    if (state.jobs.covers.running) {
      void api.cancelThumbnails();
      return;
    }
    confirmModal.request(MODAL_IDS.coversHelp, () => api.createThumbnails());
  };

  const handleCreatePlaylist = async (name: string) => {
    try {
      const created = await api.createPlaylist(name);
      await loadPlaylists();
      setSelectedPlaylistId(created.id);
      setPlaylistDetail(created);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRenamePlaylist = async (id: number, name: string) => {
    try {
      const updated = await api.updatePlaylist(id, { name });
      await loadPlaylists();
      if (selectedPlaylistId === id) {
        setPlaylistDetail(updated);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const performDeletePlaylist = async (id: number) => {
    try {
      await api.deletePlaylist(id);
      await loadPlaylists();
      if (selectedPlaylistId === id) {
        setSelectedPlaylistId(null);
        setPlaylistDetail(null);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeletePlaylist = (id: number) => {
    const isEmpty =
      playlistDetail?.id === id
        ? playlistDetail.items.length === 0
        : (playlistSummaries.find((playlist) => playlist.id === id)?.itemCount ?? 0) === 0;
    if (isEmpty) {
      void performDeletePlaylist(id);
      return;
    }
    confirmModal.request(MODAL_IDS.playlistDelete, () => performDeletePlaylist(id));
  };

  const handleRemovePlaylistItem = async (itemId: number) => {
    if (selectedPlaylistId == null) {
      return;
    }
    try {
      const updated = await api.removeFromPlaylist(selectedPlaylistId, itemId);
      setPlaylistDetail(updated);
      await loadPlaylists();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const loadPlaylistIntoQueue = async (playlistId: number, mode: PlaylistQueueMode) => {
    try {
      await api.loadPlaylistIntoQueue(playlistId, mode);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClearQueue = () => {
    if (state.playback.status !== 'playing') {
      void (async () => {
        try {
          await api.clearQueue();
          setError(null);
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })();
      return;
    }
    setClearQueueModalOpen(true);
  };

  const handleShuffleQueue = () => {
    void (async () => {
      try {
        await api.shuffleQueue();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handleToggleLoopQueue = (enabled: boolean) => {
    void (async () => {
      try {
        await api.setLoopQueue(enabled);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const runClearQueue = async (mode: 'all' | 'except_current' | 'before_current') => {
    setClearQueueModalOpen(false);
    try {
      await api.clearQueue(mode);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePlayPlaylist = (playlistId: number) => {
    if (state.queue.length === 0) {
      void loadPlaylistIntoQueue(playlistId, 'replace');
      return;
    }
    setPlayModalPlaylistId(playlistId);
  };

  const handleRemoveAiStem = (track: TrackDto) => {
    setRemoveStemTrack(track);
  };

  const handleDeleteFile = (track: TrackDto) => {
    setDeleteFileTrack(track);
  };

  const confirmDeleteFile = async () => {
    if (!deleteFileTrack) {
      return;
    }
    const trackId = deleteFileTrack.id;
    setDeleteFileTrack(null);
    try {
      await api.deleteTrack(trackId);
      setTracks((prev) => prev.filter((track) => track.id !== trackId));
      setTotal((prev) => Math.max(0, prev - 1));
      if (tracks.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await loadTracks(query, page, tracksLimit, minRating);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const confirmRemoveAiStem = async () => {
    if (!removeStemTrack) {
      return;
    }
    const trackId = removeStemTrack.id;
    setRemoveStemTrack(null);
    try {
      await api.removeKaraokeStem(trackId);
      setTracks((prev) =>
        prev.map((track) =>
          track.id === trackId ? { ...track, karaokeStemStatus: null } : track,
        ),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePlayTrack = (track: TrackDto) => {
    if (state.playback.status === 'playing') {
      setPlayModalTrack(track);
      return;
    }
    void (async () => {
      try {
        await api.playTrackNow(track.id);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handlePlayTrackNow = () => {
    if (!playModalTrack) {
      return;
    }
    const trackId = playModalTrack.id;
    setPlayModalTrack(null);
    void (async () => {
      try {
        const added = await api.playTrackNow(trackId);
        setRevealQueueItemId(added?.id ?? null);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handleQueueTrackAtEnd = () => {
    if (!playModalTrack) {
      return;
    }
    const trackId = playModalTrack.id;
    setPlayModalTrack(null);
    void (async () => {
      try {
        await api.addToQueue(trackId, 'end');
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handleQueueTrackAfterCurrent = () => {
    if (!playModalTrack) {
      return;
    }
    const trackId = playModalTrack.id;
    setPlayModalTrack(null);
    void (async () => {
      try {
        await api.addToQueue(trackId, 'after_current');
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const revealFirstAdded = (
    beforeIds: Set<number>,
    queue: Awaited<ReturnType<typeof api.addTracksToQueue>>,
  ) => {
    const firstNew = queue.find((item) => !beforeIds.has(item.id));
    setRevealQueueItemId(firstNew?.id ?? null);
  };

  const playTracksList = (list: TrackDto[]) => {
    if (list.length === 0) {
      return;
    }
    if (state.playback.status === 'playing') {
      setPlayModalPageTracks(list);
      return;
    }
    const trackIds = list.map((track) => track.id);
    void (async () => {
      try {
        const added = await api.playTracksNow(trackIds);
        setRevealQueueItemId(added?.id ?? null);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handlePlayAlbum = (album: AlbumDto) => {
    playTracksList(album.tracks);
  };

  const handleQueueAlbum = (album: AlbumDto) => {
    const trackIds = album.tracks.map((track) => track.id);
    if (trackIds.length === 0) {
      return;
    }
    const beforeIds = new Set(state.queue.map((item) => item.id));
    void (async () => {
      try {
        const queue = await api.addTracksToQueue(trackIds, 'end');
        revealFirstAdded(beforeIds, queue);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handlePlayExplorerPage = () => {
    const pageTracks =
      explorerView === 'albums'
        ? albumPageTracks
        : explorerView === 'movies'
          ? movies
          : tracks;
    if (pageTracks.length === 0) {
      return;
    }
    if (state.playback.status === 'playing') {
      setPlayModalPageTracks(pageTracks);
      return;
    }
    const trackIds = pageTracks.map((track) => track.id);
    void (async () => {
      try {
        const added = await api.playTracksNow(trackIds);
        setRevealQueueItemId(added?.id ?? null);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handlePlayExplorerPageNow = () => {
    if (!playModalPageTracks?.length) {
      return;
    }
    const trackIds = playModalPageTracks.map((track) => track.id);
    setPlayModalPageTracks(null);
    void (async () => {
      try {
        const added = await api.playTracksNow(trackIds);
        setRevealQueueItemId(added?.id ?? null);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handleQueueExplorerPageAtEnd = () => {
    if (!playModalPageTracks?.length) {
      return;
    }
    const trackIds = playModalPageTracks.map((track) => track.id);
    const beforeIds = new Set(state.queue.map((item) => item.id));
    setPlayModalPageTracks(null);
    void (async () => {
      try {
        const queue = await api.addTracksToQueue(trackIds, 'end');
        revealFirstAdded(beforeIds, queue);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const handleQueueExplorerPageAfterCurrent = () => {
    if (!playModalPageTracks?.length) {
      return;
    }
    const trackIds = playModalPageTracks.map((track) => track.id);
    const beforeIds = new Set(state.queue.map((item) => item.id));
    setPlayModalPageTracks(null);
    void (async () => {
      try {
        const queue = await api.addTracksToQueue(trackIds, 'after_current');
        revealFirstAdded(beforeIds, queue);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const playModalPlaylist = playlistSummaries.find(
    (entry) => entry.id === playModalPlaylistId,
  );

  const currentQueueIndex = state.queue.findIndex(
    (item) => item.id === state.playback.currentQueueItemId,
  );
  const hasQueueBeforeCurrent = currentQueueIndex > 0;

  const explorerListTotal =
    explorerView === 'albums'
      ? albumTotal
      : explorerView === 'movies'
        ? movieTotal
        : total;
  const explorerListPage =
    explorerView === 'albums'
      ? albumPage
      : explorerView === 'movies'
        ? moviePage
        : page;
  const pages = Math.max(1, Math.ceil(explorerListTotal / explorerListLimit));

  const goToExplorerPage = (next: number) => {
    if (explorerView === 'albums') {
      persistAlbumPage(next);
    } else if (explorerView === 'movies') {
      setMoviePage(next);
    } else {
      setPage(next);
    }
    libraryScrollRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  };
  const modalCopy =
    confirmModal.dismissId === MODAL_IDS.scanHelp
      ? {
          title: 'Scan library',
          confirmLabel: 'Start scan',
          body: (
            <ul className="modal-help-list">
              <li>
                Walks each library folder from{' '}
                <Link to="/settings">Settings</Link> for <code>.mp3</code>,{' '}
                <code>.flac</code>, and <code>.opus</code> files.
              </li>
              <li>
                Also scans the movies folder (default <code>/mnt/b</code>) for
                one title per movie folder, using local <code>movie.nfo</code>{' '}
                and poster art.
              </li>
              <li>
                Use <strong>Scan audio</strong> or <strong>Scan movies</strong>{' '}
                to index only that category.
              </li>
              <li>
                Reads tags and duration, updates the catalogue, and marks tracks
                missing from disk as unavailable.
              </li>
              <li>
                Detects sidecar <code>.lrc</code> files next to audio files; it
                does not download lyrics.
              </li>
              <li>
                Scans top-level folders in batches and shows progress here
                (for example{' '}
                <code>Scanning Rock (3/12) · 1,200 files · ~85/s</code>
                ).
              </li>
              <li>
                Already-indexed files are skipped unless size or mtime changed;
                sidecar <code>.lrc</code> files are still checked each scan unless{' '}
                <code>LIBRARY_SCAN_SKIP_LRC_ON_UNCHANGED=1</code>.
              </li>
              <li>
                Cancelled scans resume from the last completed top-level folder on
                the next scan.
              </li>
              <li>
                Optional env tuning: chunk size, metadata concurrency, FS timeouts,
                and directory mtime skipping (often unreliable on Samba).
              </li>
              <li>
                After changing library folders on Settings, choose{' '}
                <strong>Apply / Rebase</strong> so catalogue paths match before
                you scan.
              </li>
              <li>Tracks appear in the library as each batch completes.</li>
              <li>
                If folders or files cannot be read, a scrollable list appears when
                the scan finishes.
              </li>
            </ul>
          ),
        }
      : confirmModal.dismissId === MODAL_IDS.lyricsHelp
        ? {
            title: 'Fetch missing lyrics',
            confirmLabel: 'Start fetch',
            body: (
              <ul className="modal-help-list">
                <li>
                  Queries LRCLIB for tracks that still need lyrics, including retries
                  for older &ldquo;not found&rdquo; results after 60 days.
                </li>
                <li>Writes <code>.lrc</code> files next to the audio files.</li>
                <li>
                  Skips tracks that already have lyrics. Requests are rate-limited, so
                  a full pass can take a while.
                </li>
                <li>The same button cancels a running fetch.</li>
              </ul>
            ),
          }
        : confirmModal.dismissId === MODAL_IDS.coversHelp
          ? {
              title: 'Create thumbnails',
              confirmLabel: 'Start',
              body: (
                <ul className="modal-help-list">
                  <li>
                    Builds one pair of cover thumbnails per album rather than per
                    track, so a large library stays small on disk.
                  </li>
                  <li>
                    Artwork comes from a sidecar image in the album folder
                    (<code>cover.jpg</code>, <code>folder.jpg</code>, and similar)
                    or, failing that, the front cover embedded in the audio file.
                  </li>
                  <li>
                    Albums without artwork are remembered as empty and are not
                    inspected again until the files change.
                  </li>
                  <li>
                    Thumbnails are also created on demand as you browse; this pass
                    just does the whole library at once.
                  </li>
                  <li>The same button cancels a running pass.</li>
                </ul>
              ),
            }
          : confirmModal.dismissId === MODAL_IDS.playlistDelete
            ? {
                title: 'Delete playlist',
                confirmLabel: 'Delete',
                body: (
                  <p>
                    This permanently deletes the playlist and its item order. Audio files
                    in your library are not affected.
                  </p>
                ),
              }
            : null;

  return (
    <div className="app-shell">
      <section className="toolbar">
        <form className="search" onSubmit={onSearch}>
          <button
            type="button"
            className="icon-btn"
            onClick={applyPreviousSearch}
            disabled={!previousHistorySearch}
            title="Previous search"
            aria-label="Previous search"
          >
            <FiArrowLeft aria-hidden />
          </button>
          <div className="search-field">
            <input
              ref={searchInputRef}
              name="q"
              placeholder="Search title, artist, album"
              value={inputValue}
              onChange={(event) => {
                skipHistoryRecordRef.current = false;
                setHistoryCursor(null);
                setInputValue(event.target.value);
              }}
              autoComplete="off"
            />
            {inputValue !== '' ? (
              <button
                type="button"
                className="search-clear"
                onClick={clearSearchInput}
                title="Clear search"
                aria-label="Clear search"
              >
                <FiX aria-hidden />
              </button>
            ) : null}
          </div>
          {explorerView !== 'movies' ? (
          <button
            type="button"
            className="icon-btn"
            onClick={() => void pickRandomArtist()}
            title="Random"
            aria-label="Random"
          >
            <LuDices aria-hidden />
          </button>
          ) : null}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setHistoryOpen(true)}
            title="History"
            aria-label="History"
          >
            <LuHistory aria-hidden />
          </button>
          <label className="sort-control">
            Sort
            <select
              aria-label="Sort"
              value={explorerView === 'albums' ? albumSort : sort}
              onChange={(event) => {
                if (explorerView === 'albums') {
                  changeAlbumSort(parseAlbumSort(event.target.value));
                } else {
                  changeSort(parseLibrarySort(event.target.value));
                }
              }}
            >
              {explorerView === 'albums' ? (
                <>
                  <option value="album">Album</option>
                  <option value="artist">Artist</option>
                  <option value="year">Year</option>
                </>
              ) : explorerView === 'movies' ? (
                <>
                  <option value="relevance">Relevance</option>
                  <option value="title">Title</option>
                </>
              ) : (
                <>
                  <option value="relevance">Relevance</option>
                  <option value="album">Album</option>
                  <option value="artist">Artist</option>
                  <option value="title">Title</option>
                </>
              )}
            </select>
          </label>
          <button type="button" onClick={openFilters}>
            {filtersButtonLabel(filterCount)}
          </button>
          <button
            type="button"
            disabled={searchIsClear}
            onClick={resetSearch}
            title="Clear search and all filters"
          >
            Clear all
          </button>
        </form>
        <button
          type="button"
          className="toolbar-reset-view"
          onClick={() => resetViewRef.current?.()}
        >
          Reset view
        </button>
        <AppTopbar
          eyebrow="I can't sing, but it's going to be..."
          title={
            <>
              <span className="brand-kara">Kara</span>okej
            </>
          }
          scanOpen={scanOpen}
          onScan={() => setScanOpen(true)}
          extras={
            isPlayer ? (
              <span className="pill ok toolbar-player">This device plays here</span>
            ) : (
              <button
                type="button"
                className="toolbar-player"
                onClick={() => void api.claim(clientId)}
              >
                Play here
              </button>
            )
          }
        />
      </section>

      {error && <p className="error-banner">{error}</p>}

      <WorkspaceDnd
        resetViewRef={resetViewRef}
        tracks={explorerTracksForDnd}
        queue={state.queue}
        currentQueueItemId={state.playback.currentQueueItemId}
        playlistSummaries={playlistSummaries}
        selectedPlaylistId={selectedPlaylistId}
        playlistDetail={playlistDetail}
        onSelectPlaylist={setSelectedPlaylistId}
        onCreatePlaylist={(name) => void handleCreatePlaylist(name)}
        onRenamePlaylist={(id, name) => void handleRenamePlaylist(id, name)}
        onDeletePlaylist={handleDeletePlaylist}
        onRemovePlaylistItem={(itemId) => void handleRemovePlaylistItem(itemId)}
        onPlayPlaylist={handlePlayPlaylist}
        onClearQueue={handleClearQueue}
        onShuffleQueue={handleShuffleQueue}
        loopQueue={state.playback.loopQueue}
        onToggleLoopQueue={handleToggleLoopQueue}
        onExplorerBatchDrop={clearExplorerSelection}
        onPlaylistChanged={setPlaylistDetail}
        onPlaylistsRefresh={() => void loadPlaylists()}
        onPlayTrack={handlePlayTrack}
        onShowCover={setCoverTrack}
        onApplySearchTerm={applySearch}
        onManageTags={setTagTrack}
        onToggleSampleAccurateLoop={toggleSampleAccurateLoop}
        revealQueueItemId={revealQueueItemId}
        onRevealQueueItem={clearRevealQueueItem}
        library={({ activeTrackDragIds }) => (
          <LibraryExplorerPane
            explorerView={explorerView}
            explorerLayout={explorerLayout}
            onExplorerViewChange={changeExplorerView}
            onExplorerLayoutChange={changeExplorerLayout}
            playPageCount={
              explorerView === 'albums'
                ? albumPageTracks.length
                : explorerView === 'movies'
                  ? movies.length
                  : tracks.length
            }
            playPageLabel={
              explorerView === 'albums'
                ? 'album page'
                : explorerView === 'movies'
                  ? 'movies page'
                  : 'page'
            }
            onPlayPage={handlePlayExplorerPage}
          >
            <div className="library-pane-scroll" ref={libraryScrollRef}>
              {explorerView === 'movies' ? (
                movies.length === 0 && !query.trim() && filterCount === 0 ? (
                  <p className="empty">No movies match. Scan the library if it is empty.</p>
                ) : (
                  <>
                    {movies.length > 0 ? (
                      <ul
                        className={
                          explorerLayouts.movies === 'grid'
                            ? 'track-grid movie-list'
                            : 'track-list movie-list'
                        }
                      >
                        {movies.map((track, index) => {
                          const rank = (moviePage - 1) * moviesLimit + index;
                          const selected = selectedTrackIds.has(track.id);
                          const batchTrackIds = selected
                            ? orderedSelectedTrackIds
                            : [track.id];
                          const batchDragging =
                            activeTrackDragIds != null &&
                            activeTrackDragIds.length > 1 &&
                            selected &&
                            activeTrackDragIds.includes(track.id);
                          return (
                            <DraggableTrackRow
                              key={track.id}
                              track={track}
                              layout={explorerLayouts.movies}
                              selected={selected}
                              batchDragging={batchDragging}
                              batchTrackIds={batchTrackIds}
                              fetching={false}
                              onFetchLyrics={() => undefined}
                              onRate={setTrackRating}
                              onApplySearchTerm={applySearch}
                              onPlay={handlePlayTrack}
                              onEditMetadata={setMetadataTrack}
                              onRemoveAiStem={handleRemoveAiStem}
                              onDeleteFile={handleDeleteFile}
                              onShowCover={setCoverTrack}
                              onManageTags={setTagTrack}
                              onToggleSampleAccurateLoop={toggleSampleAccurateLoop}
                              onToggleSelect={() => toggleTrackSelection(track, rank)}
                            />
                          );
                        })}
                      </ul>
                    ) : null}
                    {(query.trim() || filterCount > 0) && movies.length === 0 ? (
                      <p className="empty">No movies match this search.</p>
                    ) : null}
                  </>
                )
              ) : explorerView === 'tracks' ? (
                tracks.length === 0 && !query.trim() ? (
                  <p className="empty">No songs match. Scan the library if it is empty.</p>
                ) : (
                  <>
                    {tracks.length > 0 ? (
                      <ul
                        className={
                          explorerLayouts.tracks === 'grid'
                            ? 'track-grid'
                            : 'track-list'
                        }
                      >
                        {tracks.map((track, index) => {
                          const rank = (page - 1) * tracksLimit + index;
                          const selected = selectedTrackIds.has(track.id);
                          const batchTrackIds = selected
                            ? orderedSelectedTrackIds
                            : [track.id];
                          const batchDragging =
                            activeTrackDragIds != null &&
                            activeTrackDragIds.length > 1 &&
                            selected &&
                            activeTrackDragIds.includes(track.id);
                          return (
                            <DraggableTrackRow
                              key={track.id}
                              track={track}
                              layout={explorerLayouts.tracks}
                              selected={selected}
                              batchDragging={batchDragging}
                              batchTrackIds={batchTrackIds}
                              fetching={fetchingIds.has(track.id)}
                              onFetchLyrics={(trackId) => void fetchTrackLyrics(trackId)}
                              onRate={setTrackRating}
                              onApplySearchTerm={applySearch}
                              onOpenAlbum={openAlbumFromTrack}
                              onPlay={handlePlayTrack}
                              onEditMetadata={setMetadataTrack}
                              onRemoveAiStem={handleRemoveAiStem}
                              onDeleteFile={handleDeleteFile}
                              onShowCover={setCoverTrack}
                              onManageTags={setTagTrack}
                              onToggleSampleAccurateLoop={toggleSampleAccurateLoop}
                              onToggleSelect={() => toggleTrackSelection(track, rank)}
                              showTrackNo={sort === 'album'}
                            />
                          );
                        })}
                      </ul>
                    ) : null}
                    {query.trim() && tracksReadyForQuery === query ? (
                      <SearchMissFallback
                        query={query.trim()}
                        hasLibraryMatches={tracks.length > 0}
                        ytdlpAvailable={status?.ytdlpAvailable ?? false}
                        ytsaverAvailable={status?.ytsaverAvailable ?? false}
                        downloadRunning={state.jobs.download.running}
                        downloadMessage={state.jobs.download.message}
                        onTrackDownloaded={(track) => {
                          void loadTracks(query, page, tracksLimit, minRating, hideDuplicates);
                          handlePlayTrack(track);
                        }}
                      />
                    ) : null}
                  </>
                )
              ) : albumTotal === 0 && !query.trim() ? (
                <p className="empty">No albums match. Scan the library if it is empty.</p>
              ) : (
                <>
                  {albums.length > 0 ? (
                    explorerLayouts.albums === 'grid' ? (
                      <AlbumExplorerGrid
                        albums={albums}
                        expandedAlbumKeys={expandedAlbumKeys}
                        onToggleExpanded={(albumKey) =>
                          setExpandedAlbumKeys((prev) => {
                            const next = new Set(prev);
                            if (!next.delete(albumKey)) {
                              next.add(albumKey);
                            }
                            return next;
                          })
                        }
                        selectedTrackIds={selectedTrackIds}
                        orderedSelectedTrackIds={orderedSelectedTrackIds}
                        activeTrackDragIds={activeTrackDragIds}
                        fetchingIds={fetchingIds}
                        onPlayAlbum={handlePlayAlbum}
                        onQueueAlbum={handleQueueAlbum}
                        onFetchLyrics={(trackId) => void fetchTrackLyrics(trackId)}
                        onRate={setTrackRating}
                        onApplySearchTerm={applySearch}
                        onOpenAlbum={openAlbumFromTrack}
                        onPlay={handlePlayTrack}
                        onEditMetadata={setMetadataTrack}
                        onRemoveAiStem={handleRemoveAiStem}
                        onDeleteFile={handleDeleteFile}
                        onShowCover={setCoverTrack}
                        onManageTags={setTagTrack}
                        onToggleSampleAccurateLoop={toggleSampleAccurateLoop}
                        onToggleSelect={toggleTrackSelection}
                      />
                    ) : (
                      <div className="album-explorer-list">
                        {albums.map((album, albumIndex) => {
                          const rankOffset = albums
                            .slice(0, albumIndex)
                            .reduce((sum, entry) => sum + entry.tracks.length, 0);
                          return (
                            <AlbumExplorerSection
                              key={album.key}
                              album={album}
                              rankOffset={rankOffset}
                              expanded={expandedAlbumKeys.has(album.key)}
                              onToggleExpanded={() =>
                                setExpandedAlbumKeys((prev) => {
                                  const next = new Set(prev);
                                  if (!next.delete(album.key)) {
                                    next.add(album.key);
                                  }
                                  return next;
                                })
                              }
                              selectedTrackIds={selectedTrackIds}
                              orderedSelectedTrackIds={orderedSelectedTrackIds}
                              activeTrackDragIds={activeTrackDragIds}
                              fetchingIds={fetchingIds}
                              onPlayAlbum={handlePlayAlbum}
                              onQueueAlbum={handleQueueAlbum}
                              onFetchLyrics={(trackId) => void fetchTrackLyrics(trackId)}
                              onRate={setTrackRating}
                              onApplySearchTerm={applySearch}
                              onOpenAlbum={openAlbumFromTrack}
                              onPlay={handlePlayTrack}
                              onEditMetadata={setMetadataTrack}
                              onRemoveAiStem={handleRemoveAiStem}
                              onDeleteFile={handleDeleteFile}
                              onShowCover={setCoverTrack}
                              onManageTags={setTagTrack}
                              onToggleSampleAccurateLoop={toggleSampleAccurateLoop}
                              onToggleSelect={toggleTrackSelection}
                            />
                          );
                        })}
                      </div>
                    )
                  ) : null}
                  {query.trim() && albums.length === 0 ? (
                    <p className="empty">No albums match this search.</p>
                  ) : null}
                </>
              )}
              <div className="pager">
              <button
                type="button"
                className="icon-btn"
                disabled={explorerListPage <= 1}
                onClick={() => goToExplorerPage(1)}
                title="First"
                aria-label="First"
              >
                <FiChevronsLeft aria-hidden />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={explorerListPage <= 1}
                onClick={() => goToExplorerPage(Math.max(1, explorerListPage - 1))}
                title="Previous"
                aria-label="Previous"
              >
                <FiChevronLeft aria-hidden />
              </button>
              <label className="pager-select">
                <span className="pager-select-label">Page</span>
                <select
                  value={Math.min(explorerListPage, Math.max(pages, 1))}
                  disabled={pages <= 1}
                  aria-label={`Page ${explorerListPage} of ${pages}`}
                  onChange={(event) => goToExplorerPage(Number(event.target.value))}
                >
                  {Array.from({ length: Math.max(pages, 1) }, (_, i) => i + 1).map((p) => (
                    <option key={p} value={p}>
                      {p} / {Math.max(pages, 1)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="icon-btn"
                disabled={explorerListPage >= pages}
                onClick={() => goToExplorerPage(Math.min(pages, explorerListPage + 1))}
                title="Next"
                aria-label="Next"
              >
                <FiChevronRight aria-hidden />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={explorerListPage >= pages}
                onClick={() => goToExplorerPage(pages)}
                title="Last"
                aria-label="Last"
              >
                <FiChevronsRight aria-hidden />
              </button>
              <span className="pager-summary">
                Page {explorerListPage} / {pages} ·{' '}
                {explorerView === 'albums'
                  ? `${explorerListTotal} albums`
                  : explorerView === 'movies'
                    ? `${explorerListTotal} movies`
                    : `${explorerListTotal} songs`}
              </span>
              </div>
            </div>
          </LibraryExplorerPane>
        )}
      />

      <ScanModal
        open={scanOpen}
        status={status}
        scan={state.jobs.scan}
        lyricsFetch={state.jobs.lyricsFetch}
        download={state.jobs.download}
        covers={state.jobs.covers}
        onClose={() => setScanOpen(false)}
        onScan={handleScanClick}
        onRefreshScan={handleRefreshScanClick}
        onFetchLyrics={handleFetchLyricsClick}
        onCreateThumbnails={handleCreateThumbnailsClick}
      />

      {modalCopy && (
        <Modal
          open={confirmModal.open}
          title={modalCopy.title}
          confirmLabel={modalCopy.confirmLabel}
          permanentlyDismissible
          onConfirm={confirmModal.confirm}
          onCancel={confirmModal.cancel}
        >
          {modalCopy.body}
        </Modal>
      )}

      <ScanIssuesModal
        open={scanIssuesOpen}
        issues={scanIssues}
        onClose={() => setScanIssuesOpen(false)}
      />

      <Modal
        open={scanInvalidPaths != null}
        title="Some library folders are unavailable"
        confirmLabel="Scan anyway"
        onConfirm={() => {
          setScanInvalidPaths(null);
          void runLibraryScan(true, pendingScanMediaKinds);
        }}
        onCancel={() => setScanInvalidPaths(null)}
      >
        <p>
          These saved folders cannot be scanned. Scan will continue with the
          folders that are reachable.
        </p>
        <ul className="modal-help-list">
          {scanInvalidPaths?.map((entry) => (
            <li key={entry.path}>
              <code>{entry.path}</code> — {entry.reason}
            </li>
          ))}
        </ul>
        <p>
          Fix or remove them on <Link to="/settings">Settings</Link>.
        </p>
      </Modal>

      <CoverArtModal
        track={coverTrack}
        onClose={() => setCoverTrack(null)}
        onSearch={applySearch}
      />

      {playModalPlaylist && (
        <PlayPlaylistModal
          open={playModalPlaylistId != null}
          playlistName={playModalPlaylist.name}
          onAppend={() => {
            void loadPlaylistIntoQueue(playModalPlaylist.id, 'append');
            setPlayModalPlaylistId(null);
          }}
          onReplace={() => {
            void loadPlaylistIntoQueue(playModalPlaylist.id, 'replace');
            setPlayModalPlaylistId(null);
          }}
          onCancel={() => setPlayModalPlaylistId(null)}
        />
      )}

      {playModalTrack && (
        <PlayTrackModal
          open={playModalTrack != null}
          trackTitle={playModalTrack.title}
          onPlayNow={handlePlayTrackNow}
          onQueueAtEnd={handleQueueTrackAtEnd}
          onQueueAfterCurrent={handleQueueTrackAfterCurrent}
          onCancel={() => setPlayModalTrack(null)}
        />
      )}

      {playModalPageTracks && (
        <PlayTrackModal
          open={playModalPageTracks != null}
          trackTitle={playModalPageTracks[0]?.title ?? 'Songs'}
          songCount={playModalPageTracks.length}
          onPlayNow={handlePlayExplorerPageNow}
          onQueueAtEnd={handleQueueExplorerPageAtEnd}
          onQueueAfterCurrent={handleQueueExplorerPageAfterCurrent}
          onCancel={() => setPlayModalPageTracks(null)}
        />
      )}

      <Modal
        open={removeStemTrack != null}
        title="Remove AI stem"
        confirmLabel="Remove"
        onConfirm={() => void confirmRemoveAiStem()}
        onCancel={() => setRemoveStemTrack(null)}
      >
        <p>
          Remove the AI instrumental stem for{' '}
          <strong>{removeStemTrack?.title}</strong>? This deletes the cached
          file. You can generate it again later.
        </p>
      </Modal>

      <Modal
        open={deleteFileTrack != null}
        title="Delete file"
        confirmLabel="Delete"
        onConfirm={() => void confirmDeleteFile()}
        onCancel={() => setDeleteFileTrack(null)}
      >
        <p>
          Permanently delete <strong>{deleteFileTrack?.title}</strong> from disk
          and remove it from the library?
          {deleteFileTrack &&
          (state.playback.currentTrack?.id === deleteFileTrack.id ||
            state.queue.some((item) => item.track.id === deleteFileTrack.id)) ? (
            <>
              {' '}
              This track is in the queue
              {state.playback.currentTrack?.id === deleteFileTrack.id
                ? ' and is currently playing'
                : ''}
              ; playback will stop or advance.
            </>
          ) : null}
        </p>
      </Modal>

      <ClearQueueModal
        open={clearQueueModalOpen}
        currentTrackTitle={state.playback.currentTrack?.title ?? null}
        hasBeforeCurrent={hasQueueBeforeCurrent}
        onRemoveAll={() => void runClearQueue('all')}
        onKeepCurrent={() => void runClearQueue('except_current')}
        onRemoveBeforeCurrent={() => void runClearQueue('before_current')}
        onCancel={() => setClearQueueModalOpen(false)}
      />

      <SearchHistoryModal
        open={historyOpen}
        terms={searchHistory}
        onSelect={(term) => {
          setHistoryOpen(false);
          applySearch(term);
        }}
        onClear={() => {
          clearSearchHistory();
          setSearchHistory([]);
          setHistoryCursor(null);
        }}
        onClose={() => setHistoryOpen(false)}
      />

      {tagTrack ? (
        <TagPickerModal
          mode="assign"
          track={tagTrack}
          onClose={() => setTagTrack(null)}
          onSaved={(updated) => {
            setTracks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
            setMovies((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
            setPlaylistDetail((prev) =>
              prev
                ? {
                    ...prev,
                    items: prev.items.map((item) =>
                      item.track.id === updated.id ? { ...item, track: updated } : item,
                    ),
                  }
                : prev,
            );
            const activeTags =
              explorerView === 'movies' ? movieTagNames : tagNames;
            const stillMatches = activeTags.every((name) =>
              updated.tags.some((tag) => tag.toLowerCase() === name.toLowerCase()),
            );
            if (activeTags.length > 0 && !stillMatches) {
              if (explorerView === 'movies') {
                void loadMovies(query, moviePage, moviesLimit);
              } else {
                void loadTracks(query, page, tracksLimit, minRating, hideDuplicates, tagNames);
              }
            }
          }}
        />
      ) : null}
      {importTagNames.length > 0 ? (
        <TagImportModal
          names={importTagNames}
          onClose={() => setImportTagNames([])}
          onImported={() => {
            void loadTracks(query, page, tracksLimit, minRating, hideDuplicates, tagNames);
            if (selectedPlaylistId != null) {
              void loadPlaylistDetail(selectedPlaylistId);
            }
          }}
        />
      ) : null}

      <LibraryFiltersModal
        open={filtersOpen}
        draft={filtersDraft}
        onDraftChange={setFiltersDraft}
        onApply={applyFilters}
        onCancel={() => setFiltersOpen(false)}
        variant={explorerView === 'movies' ? 'movies' : 'library'}
      />

      <LyricSearchModal
        open={lyricSearchTrack != null}
        track={lyricSearchTrack}
        onClose={() => setLyricSearchTrack(null)}
        onApplied={() => void loadTracks(query, page, tracksLimit)}
      />

      <TrackMetadataModal
        open={metadataTrack != null}
        track={metadataTrack}
        onClose={() => setMetadataTrack(null)}
        onSaved={(updated) => {
          setTracks((prev) =>
            prev.map((track) => (track.id === updated.id ? updated : track)),
          );
          setMetadataTrack((current) =>
            current?.id === updated.id ? updated : current,
          );
        }}
      />

      <PlayerBar onShowCover={setCoverTrack} />
    </div>
  );
});

function LibraryExplorerPane({
  children,
  explorerView,
  explorerLayout,
  onExplorerViewChange,
  onExplorerLayoutChange,
  playPageCount,
  playPageLabel,
  onPlayPage,
}: {
  children: ReactNode;
  explorerView: ExplorerView;
  explorerLayout: ExplorerLayout;
  onExplorerViewChange: (view: ExplorerView) => void;
  onExplorerLayoutChange: (layout: ExplorerLayout) => void;
  playPageCount: number;
  playPageLabel: string;
  onPlayPage: () => void;
}) {
  const accordion = useWorkspaceAccordion();
  const paneOpen = accordion.isOpen('library');
  const itemNoun = playPageLabel.includes('movie') ? 'movie' : 'song';
  const addLabel =
    playPageCount === 1
      ? `Play ${playPageLabel} · adds 1 ${itemNoun}`
      : `Play ${playPageLabel} · adds ${playPageCount} ${itemNoun}s`;

  return (
    <section className={`library-pane${paneAccordionClass('library', accordion)}`}>
      <div className="library-pane-toolbar">
        <PaneAccordionTrigger pane="library">
          <h2>Explorer</h2>
        </PaneAccordionTrigger>
        {paneOpen ? (
          <div className="explorer-toolbar-group">
            <div
              className="explorer-view-tabs"
              role="tablist"
              aria-label="Explorer view"
            >
              <button
                type="button"
                role="tab"
                aria-selected={explorerView === 'tracks'}
                className={explorerView === 'tracks' ? 'is-active' : undefined}
                onClick={() => onExplorerViewChange('tracks')}
              >
                Tracks
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={explorerView === 'albums'}
                className={explorerView === 'albums' ? 'is-active' : undefined}
                onClick={() => onExplorerViewChange('albums')}
              >
                Albums
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={explorerView === 'movies'}
                className={explorerView === 'movies' ? 'is-active' : undefined}
                onClick={() => onExplorerViewChange('movies')}
              >
                Movies
              </button>
            </div>
            <div
              className="explorer-layout-toggle"
              role="group"
              aria-label="Explorer layout"
            >
              <button
                type="button"
                aria-pressed={explorerLayout === 'list'}
                className={explorerLayout === 'list' ? 'is-active' : undefined}
                title="List view"
                onClick={() => onExplorerLayoutChange('list')}
              >
                <FiList aria-hidden />
              </button>
              <button
                type="button"
                aria-pressed={explorerLayout === 'grid'}
                className={explorerLayout === 'grid' ? 'is-active' : undefined}
                title="Grid view"
                onClick={() => onExplorerLayoutChange('grid')}
              >
                <FiGrid aria-hidden />
              </button>
            </div>
          </div>
        ) : null}
        {paneOpen && (
          <button
            type="button"
            className="icon-btn"
            title={addLabel}
            aria-label={addLabel}
            disabled={playPageCount === 0}
            onClick={onPlayPage}
          >
            <span className="icon-play-plus" aria-hidden>
              <FiPlay />
              <FiPlus className="icon-play-plus-badge" />
            </span>
          </button>
        )}
      </div>
      {children}
    </section>
  );
}
