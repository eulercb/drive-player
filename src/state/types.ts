// Domain types shared across the app. The `Library` shape is what gets
// serialized to Drive's appDataFolder (see src/sync/merge.ts and §5.1 of the
// build plan).

export const LIBRARY_VERSION = 1 as const

export interface Progress {
  positionSec: number
  finished: boolean
  /** ISO timestamp of last update. Drives the multi-device merge. */
  updatedAt: string
  /** deviceId of the device that last wrote this progress. */
  updatedBy: string
}

export interface Book {
  /** Drive file id. Primary key everywhere (IndexedDB, merge, UI). */
  fileId: string
  name: string
  /** Bytes, as reported by Drive/Picker. */
  size: number
  /** Filled after the audio first loads; null until known. */
  durationSec: number | null
  /** Playlist ordering. */
  order: number
  /** ISO timestamp the book was added to the library. */
  addedAt: string
  progress: Progress
}

export interface Library {
  version: typeof LIBRARY_VERSION
  books: Book[]
}

/** A file freshly returned by the Picker, before it becomes a Book. */
export interface PickedFile {
  fileId: string
  name: string
  size: number
  mimeType: string
}

export interface Chapter {
  /** 1-based index for display. */
  index: number
  title: string
  startSec: number
  /** End of this chapter (== start of next, or book duration for the last). */
  endSec: number
}

export interface StorageEstimate {
  usageBytes: number
  quotaBytes: number
  persisted: boolean
}

export type DownloadStatus =
  | { state: 'idle' }
  | { state: 'downloading'; receivedBytes: number; totalBytes: number }
  | { state: 'cached' }
  | { state: 'error'; message: string }

export function emptyLibrary(): Library {
  return { version: LIBRARY_VERSION, books: [] }
}

export function newProgress(deviceId: string): Progress {
  return {
    positionSec: 0,
    finished: false,
    updatedAt: new Date().toISOString(),
    updatedBy: deviceId,
  }
}
