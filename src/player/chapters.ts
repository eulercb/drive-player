import { createFile, type MP4ArrayBuffer, type MP4Info, type MP4Sample } from 'mp4box'
import type { Chapter } from '../state/types'

// Browsers don't expose audiobook chapters, so we parse them from the cached
// MP4 ourselves (§3.8). The common m4b layout is a QuickTime text "chapter
// track" referenced via a 'chap' track reference; each sample is a chapter
// title (2-byte length prefix + UTF-8) timed by its composition time.
//
// This is best-effort: on any parse failure (unusual layout, Nero 'chpl'-only
// files, decode quirks) we resolve to an empty list and the UI falls back to
// "no chapters".

const PARSE_TIMEOUT_MS = 15_000

export async function parseChapters(
  blob: Blob,
  durationSec: number,
): Promise<Chapter[]> {
  try {
    const buf = (await blob.arrayBuffer()) as MP4ArrayBuffer
    return await extractChapters(buf, durationSec)
  } catch {
    return []
  }
}

function extractChapters(
  buf: MP4ArrayBuffer,
  durationSec: number,
): Promise<Chapter[]> {
  return new Promise((resolve) => {
    const mp4 = createFile()
    let settled = false
    const done = (chapters: Chapter[]) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(chapters)
    }
    const timer = setTimeout(() => done([]), PARSE_TIMEOUT_MS)

    mp4.onError = () => done([])

    mp4.onReady = (info: MP4Info) => {
      const trackId = findChapterTrack(info)
      if (trackId == null) {
        done([])
        return
      }
      const track = info.tracks.find((t) => t.id === trackId)!
      const timescale = track.timescale || info.timescale || 1000

      mp4.onSamples = (_id, _user, samples: MP4Sample[]) => {
        const raw = samples
          .map((s) => ({
            startSec: s.cts / timescale,
            title: decodeTitle(s.data),
          }))
          .filter((c) => c.title.length > 0)
          .sort((a, b) => a.startSec - b.startSec)

        done(buildChapters(raw, durationSec))
      }

      mp4.setExtractionOptions(trackId, null, { nbSamples: 10_000 })
      mp4.start()
    }

    buf.fileStart = 0
    mp4.appendBuffer(buf)
    mp4.flush()
  })
}

function findChapterTrack(info: MP4Info): number | null {
  // Prefer a track referenced as 'chap'.
  for (const t of info.tracks) {
    const chap = t.references?.find((r) => r.type === 'chap')
    if (chap?.track_ids?.length) return chap.track_ids[0]
  }
  // Fall back to any text/subtitle track.
  const text = info.tracks.find(
    (t) => t.type === 'text' || /tx3g|text|sbtl/i.test(t.codec),
  )
  return text?.id ?? null
}

function decodeTitle(data: Uint8Array): string {
  if (data.length < 2) return ''
  // QuickTime text sample: 2-byte big-endian length, then UTF-8 bytes.
  const len = (data[0] << 8) | data[1]
  const end = Math.min(2 + len, data.length)
  try {
    return new TextDecoder('utf-8').decode(data.subarray(2, end)).trim()
  } catch {
    return ''
  }
}

function buildChapters(
  raw: { startSec: number; title: string }[],
  durationSec: number,
): Chapter[] {
  return raw.map((c, i) => ({
    index: i + 1,
    title: c.title,
    startSec: c.startSec,
    endSec: i + 1 < raw.length ? raw[i + 1].startSec : durationSec,
  }))
}

/** Index of the chapter containing `positionSec`, or -1 if none. */
export function chapterAt(chapters: Chapter[], positionSec: number): number {
  for (let i = chapters.length - 1; i >= 0; i--) {
    if (positionSec >= chapters[i].startSec) return i
  }
  return chapters.length ? 0 : -1
}
