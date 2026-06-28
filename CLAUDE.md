# CLAUDE.md — Drive Player

Guidance for any agent (or human) working in this repo. Read this before
changing code. It captures the build/test commands and the **hard platform
constraints** that shaped the architecture — most "obvious" alternatives are
dead ends already ruled out.

## Commands

```bash
npm install            # install deps
npm run dev            # Vite dev server at http://localhost:5173
npm test               # vitest (run once); npm run test:watch to watch
npm run build          # tsc -b + vite build → dist/
npm run preview        # serve the production build
node scripts/gen-icons.mjs   # regenerate PWA icons + favicon (no deps)
```

CI (`.github/workflows/deploy.yml`) runs `npm ci && npm test && npm run build`
then deploys `dist/` to GitHub Pages on push to `main`. Build needs the three
`VITE_GOOGLE_*` secrets.

## Invariant constraints (do not violate)

1. **Never point `<audio src>` at an authenticated Drive URL.** The element
   can't attach an `Authorization` header and Google removed the
   `?access_token=` query-param workaround. We `fetch()` the bytes ourselves and
   play from `URL.createObjectURL(blob)`. (src/drive/download.ts, AudioEngine)
2. **Drive misreports `.m4b` as `video/mp4`.** The Picker view MUST include
   `video/mp4`/`audio/*` or audiobooks are hidden; we tag the cached blob as
   `audio/mp4` ourselves. (src/drive/picker.ts, download.ts)
3. **Only request `drive.file` + `drive.appdata`.** Both are non-restricted, so
   no Google security review. NEVER request `drive` or `drive.readonly`.
4. **Tokens expire (~1h); there is no refresh token client-side.** We silently
   re-request while the tab is alive and force interactive re-auth on 401.
   (src/auth/gisClient.ts, src/drive/client.ts)
5. **Only state syncs; audio is per-device.** `library.json` in `appDataFolder`
   holds playlist + progress. Audio blobs live in IndexedDB and are never synced.
6. **Service worker precaches the app shell ONLY.** Audio caching is owned by
   the IndexedDB layer (src/cache). Do not let Workbox cache media.
7. **Chapters aren't exposed by the browser** — parse from the MP4 with mp4box
   off the fully-cached blob. (src/player/chapters.ts)
8. **Merge at book granularity**, never whole-file last-write-wins.
   (src/sync/merge.ts — pure and unit-tested; keep it that way.)

## Layout

```
src/
  auth/      gisClient.ts        GIS token client + lifecycle
  drive/     client.ts           authed fetch + 401 retry
             download.ts         streamed file download → Blob
             appData.ts          library.json load/create/save
             picker.ts           Google Picker
  cache/     idb.ts              IndexedDB blob + meta store
             quota.ts            persist() / estimate()
  player/    AudioEngine.ts      <audio> wrapper, blob URL, seeking
             mediaSession.ts     lock-screen controls
             chapters.ts         mp4box chapter parsing
  sync/      merge.ts            pure multi-device merge (+ merge.test.ts)
             syncEngine.ts       read-merge-write, serialized saves
  state/     types.ts            domain types
             device.ts           stable per-device id
             store.ts            zustand store — the orchestrator
  ui/        App, Library, Player, Settings, styles.css
  util/      debounce.ts, format.ts
```

`state/store.ts` wires everything together and holds the module-scoped
`AudioEngine` singleton. Sync triggers: pull on app start + on
visibility→visible; push (debounced) on add/remove, pause, seek, chapter jump,
a 20s interval during playback, and a flush on `pagehide`.

## Conventions

- TypeScript strict; no `any` in app code (ambient `.d.ts` for Google/mp4box
  globals live in `src/types/`).
- Keep `merge.ts` pure and fully covered by `merge.test.ts`.
- Secrets only via `VITE_*` env / GitHub secrets — never commit `.env`.
- Production base path is `/drive-player/` (REPO_BASE in vite.config.ts); change
  it if the repo is renamed.
