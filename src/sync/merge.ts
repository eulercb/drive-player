import type { Book, Library, Progress } from '../state/types'
import { LIBRARY_VERSION } from '../state/types'

/**
 * If two progress updates land within this window (ms) we treat their
 * timestamps as effectively equal and fall back to preferring the larger
 * positionSec — guards against a stale device with a slightly-ahead clock
 * clobbering real progress. (§5.3 step 3.)
 */
export const CLOCK_SKEW_WINDOW_MS = 60_000

function parseTime(iso: string): number {
  const t = Date.parse(iso)
  return Number.isNaN(t) ? 0 : t
}

/**
 * Pick the winning progress between two records for the same book.
 * Newer `updatedAt` wins. Within the skew window, the larger position wins;
 * if still tied, a `finished` flag wins, then fall back to `a`.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const ta = parseTime(a.updatedAt)
  const tb = parseTime(b.updatedAt)

  if (Math.abs(ta - tb) > CLOCK_SKEW_WINDOW_MS) {
    return ta >= tb ? a : b
  }

  // Effectively-simultaneous: prefer real progress.
  if (a.positionSec !== b.positionSec) {
    return a.positionSec > b.positionSec ? a : b
  }
  if (a.finished !== b.finished) {
    return a.finished ? a : b
  }
  // Truly indistinguishable — keep the lexicographically-later writer to be
  // deterministic regardless of argument order.
  return ta >= tb ? a : b
}

/**
 * Merge a remote library (from Drive) with the local library at book
 * granularity. Never whole-file last-write-wins:
 *  1. Union books by fileId (offline additions on both sides survive).
 *  2. Per book, keep the newer progress (mergeProgress).
 *  3. Preserve the richer metadata (durationSec once known, latest name).
 *
 * Pure and order-independent for progress; metadata prefers whichever side
 * has more information.
 */
export function mergeLibraries(local: Library, remote: Library): Library {
  const byId = new Map<string, Book>()

  const ingest = (book: Book) => {
    const existing = byId.get(book.fileId)
    if (!existing) {
      byId.set(book.fileId, { ...book, progress: { ...book.progress } })
      return
    }
    byId.set(book.fileId, mergeBook(existing, book))
  }

  for (const book of local.books) ingest(book)
  for (const book of remote.books) ingest(book)

  // Stable ordering by `order`, then addedAt as a tiebreaker.
  const books = [...byId.values()].sort((x, y) => {
    if (x.order !== y.order) return x.order - y.order
    return parseTime(x.addedAt) - parseTime(y.addedAt)
  })

  return { version: LIBRARY_VERSION, books }
}

function mergeBook(a: Book, b: Book): Book {
  const progress = mergeProgress(a.progress, b.progress)
  // Prefer the smaller order if they diverge (keeps a stable playlist); prefer
  // a known duration over null; prefer the earlier addedAt.
  return {
    fileId: a.fileId,
    name: a.name || b.name,
    size: a.size || b.size,
    durationSec: a.durationSec ?? b.durationSec,
    order: Math.min(a.order, b.order),
    addedAt: earlier(a.addedAt, b.addedAt),
    progress: { ...progress },
  }
}

function earlier(a: string, b: string): string {
  return parseTime(a) <= parseTime(b) ? a : b
}
