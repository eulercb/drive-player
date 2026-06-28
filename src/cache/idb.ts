import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

// Local, per-device cache. Audio blobs live here and are NEVER synced — only
// the small library.json state file round-trips through Drive (§3.6).

export interface CachedAudio {
  fileId: string
  blob: Blob
  size: number
  cachedAt: string
}

interface DrivePlayerDB extends DBSchema {
  audioBlobs: {
    key: string // fileId
    value: CachedAudio
  }
  appMeta: {
    key: string
    value: unknown
  }
}

const DB_NAME = 'drive-player'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<DrivePlayerDB>> | null = null

function getDB(): Promise<IDBPDatabase<DrivePlayerDB>> {
  if (!dbPromise) {
    dbPromise = openDB<DrivePlayerDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('audioBlobs')) {
          db.createObjectStore('audioBlobs', { keyPath: 'fileId' })
        }
        if (!db.objectStoreNames.contains('appMeta')) {
          db.createObjectStore('appMeta')
        }
      },
    })
  }
  return dbPromise
}

// --- audio blobs ---

export async function putAudio(fileId: string, blob: Blob): Promise<void> {
  const db = await getDB()
  await db.put('audioBlobs', {
    fileId,
    blob,
    size: blob.size,
    cachedAt: new Date().toISOString(),
  })
}

export async function getAudio(fileId: string): Promise<CachedAudio | undefined> {
  const db = await getDB()
  return db.get('audioBlobs', fileId)
}

export async function hasAudio(fileId: string): Promise<boolean> {
  const db = await getDB()
  const key = await db.getKey('audioBlobs', fileId)
  return key !== undefined
}

export async function deleteAudio(fileId: string): Promise<void> {
  const db = await getDB()
  await db.delete('audioBlobs', fileId)
}

export interface CachedInfo {
  fileId: string
  size: number
  cachedAt: string
}

/** List cached entries WITHOUT loading their blobs into memory. */
export async function listCached(): Promise<CachedInfo[]> {
  const db = await getDB()
  const all = await db.getAll('audioBlobs')
  return all.map(({ fileId, size, cachedAt }) => ({ fileId, size, cachedAt }))
}

// --- app meta (key/value) ---

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await getDB()
  return (await db.get('appMeta', key)) as T | undefined
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getDB()
  await db.put('appMeta', value, key)
}
