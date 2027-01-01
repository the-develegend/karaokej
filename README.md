# Karaokej

Self-hosted karaoke for your local network. A NestJS API indexes a music folder; a React app plays audio in the browser and shows synchronized lyrics.

## Features

- Scan one or more music libraries into a local SQLite catalogue
- Scan a movies folder (default `/mnt/b`) and play video in the browser
- Search, queue, and play tracks from any device on the LAN
- Fetch missing `.lrc` lyrics from LRCLIB and keep them next to the audio files
- Large-type karaoke display at `/karaoke`
- Karaoke modes: normal playback, realtime vocal reduction, and optional AI vocal removal (Demucs)
- Playlists, ratings, and metadata edits written back to the files

## Install and run

Requires **Node.js 22+**.

```bash
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`, add your music folders on **Settings**, apply **Apply / Rebase** when you change them, then scan the library. Movies default to `/mnt/b`; change that path on Settings if needed.

On WSL, mount the Windows Audio and Movies shares with the boot scripts in `scripts/`:

```bash
sudo install -m 755 scripts/mount-windows-audio.sh /usr/local/sbin/mount-windows-audio.sh
sudo install -m 755 scripts/mount-windows-movies.sh /usr/local/sbin/mount-windows-movies.sh
sudo install -m 755 scripts/mount-windows-shares.sh /usr/local/sbin/mount-windows-shares.sh
```

Set `/etc/wsl.conf` `[boot] command` to `/usr/local/sbin/mount-windows-shares.sh`. Do not add an fstab line for the mapped `B:` drive; mapped drives are often missing at WSL start.

Optionally fetch lyrics, search and queue tracks, and open `/karaoke` for the singer display.

On first start, paths from legacy `MUSIC_LIBRARY_PATH` in `.env` (or desktop `data/config.json`) are copied into settings once if none are saved yet.

Production:

```bash
npm run build
npm start
```

Then open `http://<host>:3000`.

## Windows desktop installer (Electron)

From WSL, build an NSIS installer (bundled ffmpeg and yt-dlp; optional Demucs download at install time, ~2 GB, internet on the Windows PC):

```bash
npm run dist:win
```

See [apps/desktop/README.md](apps/desktop/README.md) for build requirements (bundled Wine on first run), upgrade behavior, and what to verify on a real Windows PC.

## Windows portable folder (legacy)

Copy-ready folder with portable Node (no Electron):

```bash
npm run pack:windows
```

Copy `deploy-windows/` to the Windows PC, then run `setup.ps1` and `start.ps1`. See `scripts/windows/README.md`.

## Dependencies

- **Node.js 22+** — runtime; the API uses the built-in `node:sqlite` driver
- **NestJS** — API, library scan, and WebSocket session
- **React** and **Vite** — web player and karaoke UI
- **LRCLIB** — optional lyric downloads
- **Demucs** — optional AI vocal removal (`pipx install demucs`)
