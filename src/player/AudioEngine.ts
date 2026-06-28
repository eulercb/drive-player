// Thin wrapper around a single HTMLAudioElement that plays from a local blob
// URL (URL.createObjectURL) — which needs no auth and supports native seeking
// (§3.1, the riskiest assumption to prove in Phase 2).

export type AudioEvent =
  | 'time'
  | 'durationchange'
  | 'play'
  | 'pause'
  | 'ended'
  | 'ratechange'
  | 'error'

type Handler = () => void

export class AudioEngine {
  readonly el: HTMLAudioElement
  private objectUrl: string | null = null
  private currentFileId: string | null = null
  private listeners = new Map<AudioEvent, Set<Handler>>()

  constructor() {
    this.el = new Audio()
    this.el.preload = 'auto'
    this.el.addEventListener('timeupdate', () => this.emit('time'))
    this.el.addEventListener('durationchange', () => this.emit('durationchange'))
    this.el.addEventListener('play', () => this.emit('play'))
    this.el.addEventListener('pause', () => this.emit('pause'))
    this.el.addEventListener('ended', () => this.emit('ended'))
    this.el.addEventListener('ratechange', () => this.emit('ratechange'))
    this.el.addEventListener('error', () => this.emit('error'))
  }

  /** Which book is currently loaded, or null. */
  get fileId(): string | null {
    return this.currentFileId
  }

  /**
   * Load a cached blob and (optionally) seek to a start position. Revokes the
   * previous object URL to avoid leaks. Returns once metadata is ready so the
   * caller can read duration.
   */
  async load(fileId: string, blob: Blob, startSec = 0): Promise<void> {
    this.revoke()
    this.currentFileId = fileId
    this.objectUrl = URL.createObjectURL(blob)
    this.el.src = this.objectUrl

    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup()
        if (startSec > 0 && Number.isFinite(this.el.duration)) {
          this.el.currentTime = Math.min(startSec, this.el.duration)
        } else if (startSec > 0) {
          this.el.currentTime = startSec
        }
        resolve()
      }
      const onErr = () => {
        cleanup()
        reject(new Error('Failed to decode audio (unsupported codec?).'))
      }
      const cleanup = () => {
        this.el.removeEventListener('loadedmetadata', onLoaded)
        this.el.removeEventListener('error', onErr)
      }
      this.el.addEventListener('loadedmetadata', onLoaded)
      this.el.addEventListener('error', onErr)
      this.el.load()
    })
  }

  play(): Promise<void> {
    return this.el.play()
  }

  pause(): void {
    this.el.pause()
  }

  get paused(): boolean {
    return this.el.paused
  }

  get currentTime(): number {
    return this.el.currentTime
  }

  get duration(): number {
    return Number.isFinite(this.el.duration) ? this.el.duration : 0
  }

  get playbackRate(): number {
    return this.el.playbackRate
  }

  seek(sec: number): void {
    const d = this.duration
    this.el.currentTime = d ? Math.max(0, Math.min(sec, d)) : Math.max(0, sec)
  }

  skip(deltaSec: number): void {
    this.seek(this.el.currentTime + deltaSec)
  }

  setRate(rate: number): void {
    this.el.playbackRate = rate
  }

  on(event: AudioEvent, handler: Handler): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(handler)
    return () => set!.delete(handler)
  }

  private emit(event: AudioEvent): void {
    const set = this.listeners.get(event)
    if (set) for (const h of set) h()
  }

  private revoke(): void {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }
  }

  destroy(): void {
    this.pause()
    this.revoke()
    this.el.removeAttribute('src')
    this.el.load()
    this.listeners.clear()
    this.currentFileId = null
  }
}
