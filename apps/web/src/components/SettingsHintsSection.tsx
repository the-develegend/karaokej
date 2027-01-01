import type { ReactNode } from 'react';

interface HintGroup {
  title: string;
  hints: Array<{ id: string; text: ReactNode }>;
}

const HINT_GROUPS: HintGroup[] = [
  {
    title: 'Movie player',
    hints: [
      {
        id: 'move',
        text: 'Click the video to play or pause, and double-click it for fullscreen. In wider windows, hold and drag it to move it, or drag a corner to resize it.',
      },
      {
        id: 'close',
        text: 'Closing the video pauses the movie. Press Play to bring it back where you left off.',
      },
      {
        id: 'move-keys',
        text: (
          <>
            With the move button below the video selected, the <kbd>Arrow keys</kbd> move
            the player and <kbd>Shift</kbd> + <kbd>Arrow keys</kbd> resize it.
          </>
        ),
      },
      {
        id: 'subtitles',
        text: (
          <>
            To add subtitles, put an <code>.srt</code>, <code>.ass</code> or{' '}
            <code>.vtt</code> file in the movie&rsquo;s folder, or in a <code>Subs</code>{' '}
            folder inside it.
          </>
        ),
      },
      {
        id: 'converted',
        text: 'Movies in formats the browser cannot play, such as many AVI files, are converted while you watch. Jumping to another position takes a few seconds.',
      },
    ],
  },
  {
    title: 'Library, playlists and queue',
    hints: [
      {
        id: 'double-click',
        text: 'Double-click an empty part of a row to play it.',
      },
      {
        id: 'multi-select',
        text: 'Click several rows in the Explorer to select them, then drag one to add them all to the queue or a playlist. In Tracks, the selection carries over to other pages.',
      },
      {
        id: 'search-terms',
        text: 'Click a title or artist to search for it. Click an album name in the Explorer to open that album.',
      },
      {
        id: 'search-words',
        text: 'Search matches the beginnings of words in any order, so a few letters of the artist and title are enough.',
      },
      {
        id: 'clear-rating',
        text: 'To remove a rating, choose the same number of stars again. Click the left half of a star for half a star.',
      },
      {
        id: 'panes',
        text: (
          <>
            Drag the divider between two panes to resize them. Make a pane very narrow to
            collapse it, and click its strip to open it again. <kbd>Tab</kbd> to a divider
            to use <kbd>←</kbd> and <kbd>→</kbd>, with <kbd>Shift</kbd> for larger steps.
          </>
        ),
      },
    ],
  },
  {
    title: 'Playback and karaoke',
    hints: [
      {
        id: 'previous',
        text: 'More than three seconds into a song, Previous restarts it. Press it again right away for the song before.',
      },
      {
        id: 'loop-crossfade',
        text: 'Turning on Loop track turns crossfade off.',
      },
      {
        id: 'sample-loop',
        text: 'For loops without a gap, choose Sample-accurate loop in a song’s actions menu and turn on Loop track. Edit metadata has optional start and end points.',
      },
      {
        id: 'play-here',
        text: 'Only one device plays sound at a time. Choose Play here on another device to move playback there.',
      },
      {
        id: 'lyrics',
        text: 'Opening the karaoke display for a song without lyrics searches for them automatically. Lyric timing changes apply only until the next song.',
      },
    ],
  },
];

export function SettingsHintsSection() {
  return (
    <>
      {HINT_GROUPS.map((group) => (
        <section key={group.title} className="settings-panel">
          <h3 className="settings-hints-title">{group.title}</h3>
          <ul className="settings-hints">
            {group.hints.map((hint) => (
              <li key={hint.id}>{hint.text}</li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
