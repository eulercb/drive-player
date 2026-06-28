import { getMeta, setMeta } from '../cache/idb'

// A stable per-device id, used to stamp progress writes (`updatedBy`) so the
// merge can reason about which device last touched a book (§5.3).

const DEVICE_KEY = 'deviceId'
let cached: string | null = null

function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `dev-${Math.abs(hash(String(performance.now()) + navigator.userAgent))}`
}

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return h
}

export async function getDeviceId(): Promise<string> {
  if (cached) return cached
  let id = await getMeta<string>(DEVICE_KEY)
  if (!id) {
    id = randomId()
    await setMeta(DEVICE_KEY, id)
  }
  cached = id
  return id
}
