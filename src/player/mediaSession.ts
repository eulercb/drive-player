import type { AudioEngine } from './AudioEngine'

// Media Session API: play/pause/skip and scrubbing from the OS lock screen and
// notification (§3.9).

export interface MediaSessionCallbacks {
  skipSeconds: number
  onPrevChapter?: () => void
  onNextChapter?: () => void
}

export interface NowPlaying {
  title: string
  author?: string
  chapter?: string
}

export function setupMediaSession(
  engine: AudioEngine,
  cb: MediaSessionCallbacks,
): void {
  if (!('mediaSession' in navigator)) return
  const ms = navigator.mediaSession

  ms.setActionHandler('play', () => void engine.play())
  ms.setActionHandler('pause', () => engine.pause())
  ms.setActionHandler('seekbackward', (d) =>
    engine.skip(-(d.seekOffset ?? cb.skipSeconds)),
  )
  ms.setActionHandler('seekforward', (d) =>
    engine.skip(d.seekOffset ?? cb.skipSeconds),
  )
  ms.setActionHandler('seekto', (d) => {
    if (typeof d.seekTime === 'number') engine.seek(d.seekTime)
  })
  ms.setActionHandler(
    'previoustrack',
    cb.onPrevChapter ? () => cb.onPrevChapter!() : null,
  )
  ms.setActionHandler(
    'nexttrack',
    cb.onNextChapter ? () => cb.onNextChapter!() : null,
  )
}

export function setNowPlaying(now: NowPlaying): void {
  if (!('mediaSession' in navigator) || !window.MediaMetadata) return
  navigator.mediaSession.metadata = new MediaMetadata({
    title: now.chapter ? `${now.chapter}` : now.title,
    artist: now.author || 'Audiobook',
    album: now.title,
  })
}

export function setPlaybackState(playing: boolean): void {
  if (!('mediaSession' in navigator)) return
  navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
}

export function updatePositionState(engine: AudioEngine): void {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) {
    return
  }
  const duration = engine.duration
  if (!duration || !Number.isFinite(duration)) return
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: engine.playbackRate,
      position: Math.min(engine.currentTime, duration),
    })
  } catch {
    /* setPositionState throws if values are inconsistent; ignore. */
  }
}
