import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { formatBytes } from '../cache/quota'
import { listCached, type CachedInfo } from '../cache/idb'

export function Settings() {
  const signedIn = useStore((s) => s.signedIn)
  const storage = useStore((s) => s.storage)
  const books = useStore((s) => s.library.books)
  const cachedIds = useStore((s) => s.cachedIds)
  const signOut = useStore((s) => s.signOut)
  const signIn = useStore((s) => s.signIn)
  const syncPull = useStore((s) => s.syncPull)
  const deleteDownload = useStore((s) => s.deleteDownload)
  const refreshStorage = useStore((s) => s.refreshStorage)

  const [cached, setCached] = useState<CachedInfo[]>([])

  useEffect(() => {
    void listCached().then(setCached)
  }, [cachedIds])

  const usagePct =
    storage && storage.quotaBytes
      ? Math.min(100, Math.floor((storage.usageBytes / storage.quotaBytes) * 100))
      : 0

  const nameFor = (fileId: string) =>
    books.find((b) => b.fileId === fileId)?.name ?? fileId

  return (
    <section className="view settings">
      <h2>Settings</h2>

      <div className="card">
        <h3>Account</h3>
        {signedIn ? (
          <div className="row between">
            <span>Signed in to Google Drive.</span>
            <button onClick={signOut}>Sign out</button>
          </div>
        ) : (
          <div className="row between">
            <span>Signed out — cached books still play offline.</span>
            <button className="primary" onClick={() => void signIn()}>
              Sign in
            </button>
          </div>
        )}
        {signedIn && (
          <button className="link" onClick={() => void syncPull()}>
            Sync now
          </button>
        )}
      </div>

      <div className="card">
        <h3>Storage</h3>
        {storage ? (
          <>
            <div className="progressbar">
              <span style={{ width: `${usagePct}%` }} />
            </div>
            <p>
              {formatBytes(storage.usageBytes)} used
              {storage.quotaBytes ? ` of ${formatBytes(storage.quotaBytes)}` : ''} (
              {usagePct}%)
            </p>
            <p className="muted">
              Eviction-resistant storage:{' '}
              {storage.persisted ? 'granted ✓' : 'not granted'}
            </p>
          </>
        ) : (
          <p className="muted">Storage estimate unavailable.</p>
        )}
      </div>

      <div className="card">
        <h3>Downloaded books</h3>
        {cached.length === 0 ? (
          <p className="muted">No books downloaded on this device.</p>
        ) : (
          <ul className="downloads">
            {cached.map((c) => (
              <li key={c.fileId} className="row between">
                <div>
                  <div>{nameFor(c.fileId)}</div>
                  <div className="muted">{formatBytes(c.size)}</div>
                </div>
                <button
                  className="danger"
                  onClick={async () => {
                    await deleteDownload(c.fileId)
                    await refreshStorage()
                    setCached(await listCached())
                  }}
                >
                  Delete download
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="muted version">Drive Player · single-user PWA</p>
    </section>
  )
}
