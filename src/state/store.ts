import { create } from 'zustand'
import type { Book, Chapter, DownloadStatus, Library, StorageEstimate } from './types'
import { emptyLibrary, newProgress } from './types'
import { getDeviceId } from './device'
import { getMeta, setMeta, putAudio, getAudio, hasAudio, deleteAudio, listCached } from '../cache/idb'
import { requestPersist, getStorageEstimate, wouldExceedQuota } from '../cache/quota'
import { downloadFile } from '../drive/download'
import { openPicker } from '../drive/picker'
import { signIn as gisSignIn, signOut as gisSignOut, onAuthChange, isSignedIn } from '../auth/gisClient'
import { pullLibrary, pushLibrary } from '../sync/syncEngine'
import { AudioEngine } from '../player/AudioEngine'
import { setupMediaSession, setNowPlaying, setPlaybackState, updatePositionState } from '../player/mediaSession'
import { parseChapters, chapterAt } from '../player/chapters'
import { debounce } from '../util/debounce'

const LOCAL_LIBRARY_KEY = 'library'
const SKIP_SECONDS = 30
const PROGRESS_INTERVAL_MS = 20_000

// --- module-scoped singletons (not serializable into React state) ---
const engine = new AudioEngine()
let deviceId = 'unknown'
let progressTimer: ReturnType<typeof setInterval> | null = null
let booted = false

// Debounced push of the whole library to Drive (progress + playlist).
const pushDebounced = debounce(() => {
  const lib = useStore.getState().library
  pushLibrary(lib)
    .then((merged) => useStore.getState().adoptLibrary(merged))
    .catch((e) => useStore.getState().setSyncError(errMsg(e)))
}, 8_000)

interface SleepTimer {
  endsAt: number
}

interface AppState {
  ready: boolean
  signedIn: boolean
  authError: string | null
  syncError: string | null

  library: Library
  cachedIds: string[]
  storage: StorageEstimate | null

  currentFileId: string | null
  isPlaying: boolean
  positionSec: number
  durationSec: number
  playbackRate: number
  chapters: Chapter[]
  currentChapter: number
  sleepTimer: SleepTimer | null
  downloads: Record<string, DownloadStatus>

  // lifecycle
  bootstrap: () => Promise<void>
  signIn: () => Promise<void>
  signOut: () => void
  syncPull: () => Promise<void>

  // library
  addBooks: () => Promise<void>
  removeBook: (fileId: string) => Promise<void>
  download: (fileId: string) => Promise<void>
  deleteDownload: (fileId: string) => Promise<void>

  // playback
  play: (fileId: string) => Promise<void>
  togglePlay: () => void
  seek: (sec: number) => void
  skip: (delta: number) => void
  setRate: (rate: number) => void
  jumpToChapter: (index: number) => void
  setSleepTimer: (minutes: number | null) => void

  // internal
  adoptLibrary: (lib: Library) => void
  setSyncError: (msg: string | null) => void
  refreshStorage: () => Promise<void>
  commitProgress: (finished?: boolean) => void
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

async function saveLocalLibrary(lib: Library): Promise<void> {
  await setMeta(LOCAL_LIBRARY_KEY, lib)
}

export const useStore = create<AppState>((set, get) => ({
  ready: false,
  signedIn: false,
  authError: null,
  syncError: null,

  library: emptyLibrary(),
  cachedIds: [],
  storage: null,

  currentFileId: null,
  isPlaying: false,
  positionSec: 0,
  durationSec: 0,
  playbackRate: 1,
  chapters: [],
  currentChapter: -1,
  sleepTimer: null,
  downloads: {},

  bootstrap: async () => {
    if (booted) return
    booted = true
    deviceId = await getDeviceId()

    // Load last-known library + cache list so the app works offline.
    const localLib = (await getMeta<Library>(LOCAL_LIBRARY_KEY)) ?? emptyLibrary()
    const cached = await listCached()
    set({
      library: localLib,
      cachedIds: cached.map((c) => c.fileId),
      signedIn: isSignedIn(),
    })

    // Wire audio engine events.
    engine.on('time', () => {
      set({ positionSec: engine.currentTime })
      const idx = chapterAt(get().chapters, engine.currentTime)
      if (idx !== get().currentChapter) set({ currentChapter: idx })
      updatePositionState(engine)
    })
    engine.on('durationchange', () => {
      const d = engine.duration
      set({ durationSec: d })
      const fid = engine.fileId
      if (fid && d) {
        // Record duration on the book once known.
        const lib = get().library
        const next = withBook(lib, fid, (b) => ({ ...b, durationSec: d }))
        get().adoptLibrary(next)
      }
    })
    engine.on('play', () => {
      set({ isPlaying: true })
      setPlaybackState(true)
      startProgressTimer()
    })
    engine.on('pause', () => {
      set({ isPlaying: false })
      setPlaybackState(false)
      stopProgressTimer()
      get().commitProgress()
    })
    engine.on('ended', () => {
      set({ isPlaying: false })
      stopProgressTimer()
      get().commitProgress(true)
    })
    engine.on('error', () => {
      set({ syncError: 'Playback error: this file may use an unsupported codec.' })
    })

    setupMediaSession(engine, {
      skipSeconds: SKIP_SECONDS,
      onPrevChapter: () => get().jumpToChapter(get().currentChapter - 1),
      onNextChapter: () => get().jumpToChapter(get().currentChapter + 1),
    })

    onAuthChange((signedIn) => set({ signedIn }))

    await get().refreshStorage()
    set({ ready: true })

    // If we already have a live token, pull remote state in the background.
    if (isSignedIn()) get().syncPull().catch(() => {})
  },

  signIn: async () => {
    try {
      set({ authError: null })
      await gisSignIn()
      set({ signedIn: true })
      await get().syncPull()
    } catch (e) {
      set({ authError: errMsg(e) })
    }
  },

  signOut: () => {
    gisSignOut()
    set({ signedIn: false })
  },

  syncPull: async () => {
    try {
      set({ syncError: null })
      const merged = await pullLibrary(get().library)
      get().adoptLibrary(merged)
    } catch (e) {
      set({ syncError: errMsg(e) })
    }
  },

  addBooks: async () => {
    try {
      set({ syncError: null })
      const picked = await openPicker()
      if (picked.length === 0) return
      const lib = get().library
      const existing = new Set(lib.books.map((b) => b.fileId))
      let order = lib.books.length
      const additions: Book[] = picked
        .filter((p) => !existing.has(p.fileId))
        .map((p) => ({
          fileId: p.fileId,
          name: p.name,
          size: p.size,
          durationSec: null,
          order: order++,
          addedAt: new Date().toISOString(),
          progress: newProgress(deviceId),
        }))
      if (additions.length === 0) return
      const next: Library = { ...lib, books: [...lib.books, ...additions] }
      get().adoptLibrary(next)
      pushDebounced()
    } catch (e) {
      set({ syncError: errMsg(e) })
    }
  },

  removeBook: async (fileId) => {
    await deleteAudio(fileId).catch(() => {})
    const lib = get().library
    const next: Library = {
      ...lib,
      books: lib.books.filter((b) => b.fileId !== fileId),
    }
    if (get().currentFileId === fileId) {
      engine.pause()
      set({ currentFileId: null, chapters: [], currentChapter: -1 })
    }
    get().adoptLibrary(next)
    set({ cachedIds: get().cachedIds.filter((id) => id !== fileId) })
    await get().refreshStorage()
    pushDebounced()
  },

  download: async (fileId) => {
    const book = get().library.books.find((b) => b.fileId === fileId)
    if (!book) return
    if (await hasAudio(fileId)) {
      setDownload(set, fileId, { state: 'cached' })
      return
    }
    try {
      const est = await getStorageEstimate()
      if (wouldExceedQuota(est, book.size)) {
        setDownload(set, fileId, {
          state: 'error',
          message: 'Not enough storage. Remove a download and try again.',
        })
        return
      }
      await requestPersist()
      setDownload(set, fileId, { state: 'downloading', receivedBytes: 0, totalBytes: book.size })
      const blob = await downloadFile(fileId, book.size, (p) => {
        setDownload(set, fileId, {
          state: 'downloading',
          receivedBytes: p.receivedBytes,
          totalBytes: p.totalBytes,
        })
      })
      await putAudio(fileId, blob)
      setDownload(set, fileId, { state: 'cached' })
      if (!get().cachedIds.includes(fileId)) {
        set({ cachedIds: [...get().cachedIds, fileId] })
      }
      await get().refreshStorage()
    } catch (e) {
      setDownload(set, fileId, { state: 'error', message: errMsg(e) })
    }
  },

  deleteDownload: async (fileId) => {
    await deleteAudio(fileId).catch(() => {})
    if (get().currentFileId === fileId) {
      engine.pause()
      set({ currentFileId: null, chapters: [], currentChapter: -1, isPlaying: false })
    }
    set({
      cachedIds: get().cachedIds.filter((id) => id !== fileId),
      downloads: { ...get().downloads, [fileId]: { state: 'idle' } },
    })
    await get().refreshStorage()
  },

  play: async (fileId) => {
    try {
      set({ syncError: null })
      let cached = await getAudio(fileId)
      if (!cached) {
        await get().download(fileId)
        cached = await getAudio(fileId)
      }
      if (!cached) return // download failed; status already set

      const book = get().library.books.find((b) => b.fileId === fileId)
      const startSec = book?.progress.finished ? 0 : book?.progress.positionSec ?? 0

      await engine.load(fileId, cached.blob, startSec)
      engine.setRate(get().playbackRate)
      set({
        currentFileId: fileId,
        durationSec: engine.duration,
        positionSec: engine.currentTime,
        chapters: [],
        currentChapter: -1,
      })
      setNowPlaying({ title: book?.name ?? 'Audiobook' })
      await engine.play()

      // Parse chapters off the cached blob in the background.
      parseChapters(cached.blob, engine.duration || book?.durationSec || 0)
        .then((chapters) => {
          if (get().currentFileId !== fileId) return
          set({ chapters, currentChapter: chapterAt(chapters, engine.currentTime) })
        })
        .catch(() => {})
    } catch (e) {
      setDownload(set, fileId, { state: 'error', message: errMsg(e) })
      set({ syncError: errMsg(e) })
    }
  },

  togglePlay: () => {
    if (!get().currentFileId) return
    if (engine.paused) void engine.play()
    else engine.pause()
  },

  seek: (sec) => {
    engine.seek(sec)
    set({ positionSec: engine.currentTime })
    get().commitProgress()
  },

  skip: (delta) => {
    engine.skip(delta)
    set({ positionSec: engine.currentTime })
    get().commitProgress()
  },

  setRate: (rate) => {
    engine.setRate(rate)
    set({ playbackRate: rate })
    void setMeta('playbackRate', rate)
  },

  jumpToChapter: (index) => {
    const ch = get().chapters
    if (index < 0 || index >= ch.length) return
    engine.seek(ch[index].startSec)
    set({ positionSec: ch[index].startSec, currentChapter: index })
    const book = get().library.books.find((b) => b.fileId === get().currentFileId)
    setNowPlaying({ title: book?.name ?? 'Audiobook', chapter: ch[index].title })
    get().commitProgress()
  },

  setSleepTimer: (minutes) => {
    if (minutes == null) {
      set({ sleepTimer: null })
      return
    }
    set({ sleepTimer: { endsAt: Date.now() + minutes * 60_000 } })
  },

  adoptLibrary: (lib) => {
    set({ library: lib })
    void saveLocalLibrary(lib)
  },

  setSyncError: (msg) => set({ syncError: msg }),

  refreshStorage: async () => {
    const storage = await getStorageEstimate().catch(() => null)
    if (storage) set({ storage })
  },

  commitProgress: (finished?: boolean) => {
    const fileId = get().currentFileId
    if (!fileId) return
    const positionSec = engine.currentTime
    const lib = get().library
    const next = withBook(lib, fileId, (b) => ({
      ...b,
      durationSec: b.durationSec ?? (engine.duration || null),
      progress: {
        positionSec,
        finished: finished ?? b.progress.finished,
        updatedAt: new Date().toISOString(),
        updatedBy: deviceId,
      },
    }))
    get().adoptLibrary(next)
    pushDebounced()
  },
}))

// --- helpers ---

function withBook(lib: Library, fileId: string, fn: (b: Book) => Book): Library {
  return {
    ...lib,
    books: lib.books.map((b) => (b.fileId === fileId ? fn(b) : b)),
  }
}

function setDownload(
  set: (partial: Partial<AppState>) => void,
  fileId: string,
  status: DownloadStatus,
): void {
  set({ downloads: { ...useStore.getState().downloads, [fileId]: status } })
}

function startProgressTimer(): void {
  stopProgressTimer()
  progressTimer = setInterval(() => {
    const s = useStore.getState()
    s.commitProgress()
    if (s.sleepTimer && Date.now() >= s.sleepTimer.endsAt) {
      engine.pause()
      s.setSleepTimer(null)
    }
  }, PROGRESS_INTERVAL_MS)
}

function stopProgressTimer(): void {
  if (progressTimer) {
    clearInterval(progressTimer)
    progressTimer = null
  }
}

// Restore saved playback rate once on module load.
void getMeta<number>('playbackRate').then((r) => {
  if (r && r > 0) {
    engine.setRate(r)
    useStore.setState({ playbackRate: r })
  }
})

// Persist on tab hide and re-pull on return.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      useStore.getState().commitProgress()
      pushDebounced.flush()
    } else {
      const s = useStore.getState()
      if (s.signedIn) s.syncPull().catch(() => {})
    }
  })
  window.addEventListener('pagehide', () => {
    useStore.getState().commitProgress()
    pushDebounced.flush()
  })
}
