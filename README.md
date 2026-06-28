# Drive Player — Audiobooks PWA

A browser-based Progressive Web App for listening to your own **`.m4b`
audiobooks stored on Google Drive**. Pick files from Drive, the app downloads
and caches each book locally, plays it with chapter navigation and lock-screen
controls, and syncs your playlist + listening position through Google Drive so
you can stop on one device and resume on another.

This is a **single-user, personal app** — your own Google account, your own
OAuth client. There is no backend.

## How it works (the short version)

- **Download-then-cache, not streaming.** The `<audio>` element can't send an
  `Authorization` header, so we do one authenticated `fetch()` of the file,
  store the `Blob` in IndexedDB, and play from a local `blob:` URL that needs no
  auth and supports native seeking.
- **`drive.file` + `drive.appdata` scopes only.** Both are non-sensitive, so no
  Google security review. Files are chosen with the Google Picker.
- **Only state syncs.** A single `library.json` in Drive's hidden
  `appDataFolder` holds the playlist + per-book progress. Audio bytes stay
  local to each device.

## Quick start (local dev)

```bash
npm install
cp .env.example .env     # then fill in your Google credentials (see below)
npm run dev              # http://localhost:5173
```

Other commands:

```bash
npm test                 # unit tests (merge logic, etc.)
npm run build            # typecheck + production build to dist/
npm run preview          # serve the production build locally
```

## Google Cloud setup (you must do this once)

The app needs three values from a Google Cloud project. **The agent cannot
create these for you** — they require your Google account.

1. **Create a project** at <https://console.cloud.google.com>.
2. **Enable APIs:** "Google Drive API" and "Google Picker API".
3. **OAuth consent screen:** User type *External*, keep it in *Testing*, and
   add your own Google account as a *test user*. Add scopes
   `.../auth/drive.file` and `.../auth/drive.appdata` (both non-sensitive — no
   verification needed for personal use).
4. **Create an OAuth 2.0 Client ID** (type *Web application*). Authorized
   JavaScript origins:
   - `http://localhost:5173` (Vite dev)
   - `https://<username>.github.io` (GitHub Pages)
5. **Create an API key** (used by the Picker). Restrict it to the Picker API and
   the origins above.
6. Collect:
   - **OAuth Client ID** → `VITE_GOOGLE_CLIENT_ID`
   - **API key** → `VITE_GOOGLE_API_KEY`
   - **App ID** = the GCP **project number** → `VITE_GOOGLE_APP_ID`

Put them in `.env` for local dev (never commit it). For deployment, add the same
three as **GitHub Actions repository secrets** (Settings → Secrets and variables
→ Actions).

## Deployment (GitHub Pages)

`.github/workflows/deploy.yml` builds and deploys to GitHub Pages on every push
to `main`. Enable Pages (Settings → Pages → Source: *GitHub Actions*) and add the
three secrets above. The production base path is `/drive-player/` to match the
repo name; if you rename the repo, update `REPO_BASE` in `vite.config.ts`.

## Status / roadmap

Implemented: auth + Picker, download-then-cache, blob playback with seeking,
offline play, Drive sync with multi-device merge, chapters (mp4box), playback
speed, sleep timer, Media Session, storage/download management.

Deferred (see the build plan): backend token refresh, OPFS resumable downloads,
stream-while-caching, iOS-specific hardening. iOS Safari is expected to work for
the core flow but hasn't been hardened — small quota and aggressive eviction are
the known rough edges.

See [`CLAUDE.md`](./CLAUDE.md) for architecture, constraints, and conventions.
