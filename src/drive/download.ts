import { driveFetch, DriveError, DRIVE_API } from './client'

export interface DownloadProgress {
  receivedBytes: number
  totalBytes: number
}

/**
 * Download a Drive file's bytes with a single authenticated request and return
 * a Blob. This is the heart of the "download-then-cache" strategy: the
 * <audio> element cannot send an Authorization header, so we fetch the bytes
 * ourselves and later play from URL.createObjectURL(blob) (§3.1).
 *
 * @param fileId   Drive file id.
 * @param expectedSize  Size from the Picker/library, used for progress when the
 *                      response has no Content-Length.
 * @param onProgress  Called as bytes arrive.
 */
export async function downloadFile(
  fileId: string,
  expectedSize: number,
  onProgress?: (p: DownloadProgress) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const url = `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`
  const res = await driveFetch(url, { signal })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new DriveError(
      `Download failed (${res.status}): ${body.slice(0, 200)}`,
      res.status,
    )
  }

  const lengthHeader = res.headers.get('Content-Length')
  const totalBytes = lengthHeader ? Number(lengthHeader) : expectedSize

  // Stream so we can report progress. Fall back to res.blob() if the body
  // isn't a readable stream (older engines).
  if (!res.body || typeof res.body.getReader !== 'function') {
    const blob = await res.blob()
    onProgress?.({ receivedBytes: blob.size, totalBytes: blob.size })
    return blob
  }

  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      received += value.length
      onProgress?.({ receivedBytes: received, totalBytes })
    }
  }

  // m4b is an MP4 subset; Drive misreports MIME as video/mp4. We tag the blob
  // as audio/mp4 so the <audio> element treats it correctly (§3.2).
  return new Blob(chunks as BlobPart[], { type: 'audio/mp4' })
}
