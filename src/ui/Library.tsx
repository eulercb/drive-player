import { useStore } from '../state/store'
import type { Book, DownloadStatus } from '../state/types'
import { formatBytes } from '../cache/quota'
import { formatTime } from '../util/format'

export function Library() {
  const signedIn = useStore((s) => s.signedIn)
  const authError = useStore((s) => s.authError)
  const books = useStore((s) => s.library.books)
  const signIn = useStore((s) => s.signIn)
  const addBooks = useStore((s) => s.addBooks)

  return (
    <section className="view library">
      <div className="row between">
        <h2>Library</h2>
        {signedIn ? (
          <button className="primary" onClick={() => void addBooks()}>
            + Add books
          </button>
        ) : (
          <button className="primary" onClick={() => void signIn()}>
            Sign in with Google
          </button>
        )}
      </div>

      {authError && <p className="error">{authError}</p>}

      {books.length === 0 ? (
        <p className="empty">
          {signedIn
            ? 'No books yet. Tap “Add books” to pick .m4b files from Drive.'
            : 'Sign in to pick audiobooks from your Google Drive.'}
        </p>
      ) : (
        <ul className="booklist">
          {[...books]
            .sort((a, b) => a.order - b.order)
            .map((b) => (
              <BookRow key={b.fileId} book={b} />
            ))}
        </ul>
      )}
    </section>
  )
}

function BookRow({ book }: { book: Book }) {
  const cached = useStore((s) => s.cachedIds.includes(book.fileId))
  const status = useStore((s) => s.downloads[book.fileId]) ?? { state: 'idle' }
  const currentFileId = useStore((s) => s.currentFileId)
  const play = useStore((s) => s.play)
  const download = useStore((s) => s.download)
  const removeBook = useStore((s) => s.removeBook)

  const isCurrent = currentFileId === book.fileId
  const pct = progressPct(book)

  return (
    <li className={`book ${isCurrent ? 'current' : ''}`}>
      <div className="book-main">
        <div className="book-title">{book.name}</div>
        <div className="book-meta">
          {formatBytes(book.size)}
          {book.durationSec ? ` · ${formatTime(book.durationSec)}` : ''}
          {book.progress.finished
            ? ' · finished'
            : pct > 0
              ? ` · ${pct}%`
              : ''}
        </div>
        {pct > 0 && !book.progress.finished && (
          <div className="progressbar" aria-hidden>
            <span style={{ width: `${pct}%` }} />
          </div>
        )}
        <DownloadLine status={status} />
      </div>

      <div className="book-actions">
        <button className="primary" onClick={() => void play(book.fileId)}>
          {isCurrent ? 'Open' : cached ? 'Play' : 'Download & play'}
        </button>
        {!cached && status.state !== 'downloading' && (
          <button onClick={() => void download(book.fileId)}>Download</button>
        )}
        <button
          className="danger"
          onClick={() => {
            if (confirm(`Remove “${book.name}” from your library?`)) {
              void removeBook(book.fileId)
            }
          }}
        >
          Remove
        </button>
      </div>
    </li>
  )
}

function DownloadLine({ status }: { status: DownloadStatus }) {
  if (status.state === 'downloading') {
    const pct = status.totalBytes
      ? Math.floor((status.receivedBytes / status.totalBytes) * 100)
      : 0
    return (
      <div className="download">
        <div className="progressbar">
          <span style={{ width: `${pct}%` }} />
        </div>
        <span className="download-text">
          Downloading {formatBytes(status.receivedBytes)} / {formatBytes(status.totalBytes)} ({pct}%)
        </span>
      </div>
    )
  }
  if (status.state === 'cached') {
    return <div className="download cached">✓ Downloaded</div>
  }
  if (status.state === 'error') {
    return <div className="download error">{status.message}</div>
  }
  return null
}

function progressPct(book: Book): number {
  if (book.progress.finished) return 100
  if (!book.durationSec || book.durationSec <= 0) return 0
  return Math.min(100, Math.floor((book.progress.positionSec / book.durationSec) * 100))
}
