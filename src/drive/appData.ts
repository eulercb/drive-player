import { driveFetch, driveJson, DriveError, DRIVE_API, DRIVE_UPLOAD } from './client'
import type { Library } from '../state/types'
import { emptyLibrary } from '../state/types'

// The single sync-state file lives in the hidden, app-scoped appDataFolder
// (§5.1). Only this small JSON round-trips through Drive — never audio bytes.
export const LIBRARY_FILENAME = 'library.json'

interface DriveFileMeta {
  id: string
  name: string
  modifiedTime?: string
}

interface FileList {
  files: DriveFileMeta[]
}

export interface RemoteLibrary {
  /** Drive file id of library.json, or null if it doesn't exist yet. */
  fileId: string | null
  library: Library
}

/** Find library.json in appDataFolder, or null if absent. */
async function findLibraryFile(): Promise<DriveFileMeta | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${LIBRARY_FILENAME}'`,
    fields: 'files(id,name,modifiedTime)',
    pageSize: '10',
  })
  const data = await driveJson<FileList>(`${DRIVE_API}/files?${params}`)
  return data.files[0] ?? null
}

/** Load the remote library, returning an empty one if it has never been saved. */
export async function loadRemoteLibrary(): Promise<RemoteLibrary> {
  const meta = await findLibraryFile()
  if (!meta) return { fileId: null, library: emptyLibrary() }

  const res = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(meta.id)}?alt=media`,
  )
  if (!res.ok) {
    throw new DriveError(`Failed to read ${LIBRARY_FILENAME}`, res.status)
  }
  const library = (await res.json()) as Library
  return { fileId: meta.id, library }
}

/** Create library.json in appDataFolder (metadata only) and return its id. */
async function createLibraryFile(): Promise<string> {
  const meta = await driveJson<DriveFileMeta>(`${DRIVE_API}/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: LIBRARY_FILENAME,
      parents: ['appDataFolder'],
      mimeType: 'application/json',
    }),
  })
  return meta.id
}

/**
 * Write the library back to Drive. Creates the file on first save. Returns the
 * (possibly newly-created) file id so the caller can cache it.
 */
export async function saveRemoteLibrary(
  fileId: string | null,
  library: Library,
): Promise<string> {
  const id = fileId ?? (await createLibraryFile())
  const res = await driveFetch(
    `${DRIVE_UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(library),
    },
  )
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new DriveError(
      `Failed to save ${LIBRARY_FILENAME} (${res.status}): ${body.slice(0, 200)}`,
      res.status,
    )
  }
  return id
}
