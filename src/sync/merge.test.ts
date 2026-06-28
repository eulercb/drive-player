import { describe, expect, it } from 'vitest'
import { mergeLibraries, mergeProgress, CLOCK_SKEW_WINDOW_MS } from './merge'
import type { Book, Library, Progress } from '../state/types'
import { LIBRARY_VERSION } from '../state/types'

function prog(p: Partial<Progress>): Progress {
  return {
    positionSec: 0,
    finished: false,
    updatedAt: '2026-06-28T12:00:00.000Z',
    updatedBy: 'dev-a',
    ...p,
  }
}

function book(p: Partial<Book>): Book {
  return {
    fileId: 'f1',
    name: 'Book One.m4b',
    size: 100,
    durationSec: null,
    order: 0,
    addedAt: '2026-06-28T10:00:00.000Z',
    progress: prog({}),
    ...p,
  }
}

function lib(books: Book[]): Library {
  return { version: LIBRARY_VERSION, books }
}

describe('mergeProgress', () => {
  it('newer updatedAt wins when outside skew window', () => {
    const older = prog({ positionSec: 500, updatedAt: '2026-06-28T12:00:00.000Z' })
    const newer = prog({ positionSec: 10, updatedAt: '2026-06-28T13:00:00.000Z' })
    expect(mergeProgress(older, newer)).toBe(newer)
    expect(mergeProgress(newer, older)).toBe(newer)
  })

  it('within skew window, larger position wins', () => {
    const base = Date.parse('2026-06-28T12:00:00.000Z')
    const a = prog({ positionSec: 300, updatedAt: new Date(base).toISOString() })
    const b = prog({
      positionSec: 800,
      updatedAt: new Date(base + CLOCK_SKEW_WINDOW_MS / 2).toISOString(),
    })
    expect(mergeProgress(a, b)).toBe(b)
    expect(mergeProgress(b, a)).toBe(b)
  })

  it('equal timestamps and positions: finished flag wins', () => {
    const a = prog({ positionSec: 100, finished: false })
    const b = prog({ positionSec: 100, finished: true })
    expect(mergeProgress(a, b).finished).toBe(true)
    expect(mergeProgress(b, a).finished).toBe(true)
  })

  it('is order-independent for the winner', () => {
    const a = prog({ positionSec: 100, updatedAt: '2026-06-28T12:00:00.000Z' })
    const b = prog({ positionSec: 200, updatedAt: '2026-06-28T12:00:10.000Z' })
    expect(mergeProgress(a, b)).toEqual(mergeProgress(b, a))
  })
})

describe('mergeLibraries', () => {
  it('unions books added offline on two devices', () => {
    const local = lib([book({ fileId: 'a', order: 0 })])
    const remote = lib([book({ fileId: 'b', order: 1 })])
    const merged = mergeLibraries(local, remote)
    expect(merged.books.map((x) => x.fileId).sort()).toEqual(['a', 'b'])
  })

  it('keeps newer progress per book', () => {
    const local = lib([
      book({
        fileId: 'a',
        progress: prog({ positionSec: 10, updatedAt: '2026-06-28T12:00:00.000Z' }),
      }),
    ])
    const remote = lib([
      book({
        fileId: 'a',
        progress: prog({ positionSec: 999, updatedAt: '2026-06-28T14:00:00.000Z' }),
      }),
    ])
    const merged = mergeLibraries(local, remote)
    expect(merged.books).toHaveLength(1)
    expect(merged.books[0].progress.positionSec).toBe(999)
  })

  it('prefers a known duration over null', () => {
    const local = lib([book({ fileId: 'a', durationSec: null })])
    const remote = lib([book({ fileId: 'a', durationSec: 1234 })])
    expect(mergeLibraries(local, remote).books[0].durationSec).toBe(1234)
  })

  it('preserves the finished flag through a merge', () => {
    const local = lib([
      book({ fileId: 'a', progress: prog({ finished: true, positionSec: 100 }) }),
    ])
    const remote = lib([
      book({ fileId: 'a', progress: prog({ finished: false, positionSec: 100 }) }),
    ])
    expect(mergeLibraries(local, remote).books[0].progress.finished).toBe(true)
  })

  it('orders books by order field', () => {
    const local = lib([book({ fileId: 'a', order: 2 }), book({ fileId: 'b', order: 0 })])
    const remote = lib([book({ fileId: 'c', order: 1 })])
    expect(mergeLibraries(local, remote).books.map((x) => x.fileId)).toEqual([
      'b',
      'c',
      'a',
    ])
  })

  it('is idempotent', () => {
    const local = lib([book({ fileId: 'a' }), book({ fileId: 'b', order: 1 })])
    const remote = lib([book({ fileId: 'a' })])
    const once = mergeLibraries(local, remote)
    const twice = mergeLibraries(once, remote)
    expect(twice).toEqual(once)
  })
})
