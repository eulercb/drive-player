import { loadRemoteLibrary, saveRemoteLibrary } from '../drive/appData'
import { mergeLibraries } from './merge'
import { setMeta } from '../cache/idb'
import { emptyLibrary, type Library } from '../state/types'

// Orchestrates state sync with Drive. Every write is a read-merge-write so a
// concurrent device never gets clobbered (§5.3). Saves are serialized through a
// single promise chain to avoid racing ourselves.

const LIBRARY_FILE_KEY = 'libraryFileId'

let saveChain: Promise<Library> = Promise.resolve(emptyLibrary())

/**
 * Pull the remote library and merge it into `local`. Call on app start and on
 * visibility→visible.
 */
export async function pullLibrary(local: Library): Promise<Library> {
  const remote = await loadRemoteLibrary()
  if (remote.fileId) await setMeta(LIBRARY_FILE_KEY, remote.fileId)
  return mergeLibraries(local, remote.library)
}

/**
 * Read-merge-write: fetch the current remote state, merge `local` into it,
 * write it back. Serialized so overlapping saves don't race. Returns the merged
 * library that was persisted (callers should adopt it as the new local state).
 */
export function pushLibrary(local: Library): Promise<Library> {
  saveChain = saveChain
    .catch(() => local) // a previous failure shouldn't block this save
    .then(async () => {
      const remote = await loadRemoteLibrary()
      const merged = mergeLibraries(local, remote.library)
      const id = await saveRemoteLibrary(remote.fileId, merged)
      await setMeta(LIBRARY_FILE_KEY, id)
      return merged
    })
  return saveChain
}
