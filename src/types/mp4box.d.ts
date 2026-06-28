// Minimal typings for the bits of mp4box.js we use to read chapter metadata.
declare module 'mp4box' {
  export interface MP4TrackReference {
    type: string
    track_ids: number[]
  }

  export interface MP4Track {
    id: number
    type?: string
    codec: string
    timescale: number
    duration: number
    references?: MP4TrackReference[]
  }

  export interface MP4Info {
    tracks: MP4Track[]
    duration: number
    timescale: number
  }

  export interface MP4Sample {
    cts: number
    dts: number
    duration: number
    data: Uint8Array
  }

  export interface MP4ArrayBuffer extends ArrayBuffer {
    fileStart: number
  }

  export interface MP4File {
    onReady?: (info: MP4Info) => void
    onError?: (e: string) => void
    onSamples?: (id: number, user: unknown, samples: MP4Sample[]) => void
    appendBuffer(data: MP4ArrayBuffer): number
    start(): void
    stop(): void
    flush(): void
    setExtractionOptions(
      id: number,
      user?: unknown,
      options?: { nbSamples?: number },
    ): void
  }

  export function createFile(): MP4File
}
