import { getAccessToken, reauth } from '../auth/gisClient'

export const DRIVE_API = 'https://www.googleapis.com/drive/v3'
export const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'DriveError'
  }
}

/**
 * fetch() against a Google API with the bearer token attached. On a 401 it
 * forces a single interactive re-auth and retries once (§3.4). Other non-2xx
 * responses throw a DriveError.
 */
export async function driveFetch(
  input: string,
  init: RequestInit = {},
  { retryOn401 = true } = {},
): Promise<Response> {
  const token = await getAccessToken()
  const res = await fetch(input, withAuth(init, token))
  if (res.status === 401 && retryOn401) {
    const fresh = await reauth()
    return fetch(input, withAuth(init, fresh))
  }
  return res
}

function withAuth(init: RequestInit, token: string): RequestInit {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  return { ...init, headers }
}

export async function driveJson<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await driveFetch(input, init)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new DriveError(
      `Drive request failed (${res.status}): ${body.slice(0, 200)}`,
      res.status,
    )
  }
  return (await res.json()) as T
}
