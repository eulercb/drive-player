import { useStore } from '../state/store'
import { formatTime } from '../util/format'

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]
const SLEEP_OPTIONS = [5, 10, 15, 30, 45, 60]

export function Player() {
  const fileId = useStore((s) => s.currentFileId)
  const books = useStore((s) => s.library.books)
  const isPlaying = useStore((s) => s.isPlaying)
  const position = useStore((s) => s.positionSec)
  const duration = useStore((s) => s.durationSec)
  const rate = useStore((s) => s.playbackRate)
  const chapters = useStore((s) => s.chapters)
  const currentChapter = useStore((s) => s.currentChapter)
  const sleepTimer = useStore((s) => s.sleepTimer)

  const togglePlay = useStore((s) => s.togglePlay)
  const seek = useStore((s) => s.seek)
  const skip = useStore((s) => s.skip)
  const setRate = useStore((s) => s.setRate)
  const jumpToChapter = useStore((s) => s.jumpToChapter)
  const setSleepTimer = useStore((s) => s.setSleepTimer)

  const book = books.find((b) => b.fileId === fileId)
  if (!book) {
    return (
      <section className="view player">
        <p className="empty">Nothing playing. Pick a book from your Library.</p>
      </section>
    )
  }

  const chapterTitle =
    currentChapter >= 0 && chapters[currentChapter]
      ? chapters[currentChapter].title
      : null

  return (
    <section className="view player">
      <h2 className="now-title">{book.name}</h2>
      {chapterTitle && <p className="now-chapter">{chapterTitle}</p>}

      <input
        className="scrubber"
        type="range"
        min={0}
        max={Math.max(duration, 1)}
        step={1}
        value={Math.min(position, duration || position)}
        onChange={(e) => seek(Number(e.target.value))}
        aria-label="Seek"
      />
      <div className="row between times">
        <span>{formatTime(position)}</span>
        <span>-{formatTime(Math.max(0, duration - position))}</span>
      </div>

      <div className="controls">
        <button onClick={() => skip(-30)} aria-label="Back 30 seconds">
          ⏪ 30
        </button>
        <button onClick={() => skip(-15)} aria-label="Back 15 seconds">
          ⏴ 15
        </button>
        <button className="playpause primary" onClick={togglePlay}>
          {isPlaying ? '⏸' : '▶'}
        </button>
        <button onClick={() => skip(15)} aria-label="Forward 15 seconds">
          15 ⏵
        </button>
        <button onClick={() => skip(30)} aria-label="Forward 30 seconds">
          30 ⏩
        </button>
      </div>

      <div className="row between options">
        <label>
          Speed&nbsp;
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
            {RATES.map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>

        <label>
          Sleep&nbsp;
          <select
            value={sleepTimer ? 'on' : ''}
            onChange={(e) => {
              const v = e.target.value
              setSleepTimer(v === '' ? null : Number(v))
            }}
          >
            <option value="">Off</option>
            {sleepTimer && <option value="on">Running…</option>}
            {SLEEP_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
      </div>

      {chapters.length > 0 && (
        <div className="chapters">
          <h3>Chapters</h3>
          <ul>
            {chapters.map((c, i) => (
              <li key={c.index}>
                <button
                  className={i === currentChapter ? 'active' : ''}
                  onClick={() => jumpToChapter(i)}
                >
                  <span className="ch-title">{c.title}</span>
                  <span className="ch-time">{formatTime(c.startSec)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
