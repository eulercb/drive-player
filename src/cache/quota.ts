import { getMeta, setMeta } from './idb'
import type { StorageEstimate } from '../state/types'

// Storage quota & eviction handling (§3.5). persist() is reliable on desktop,
// flaky on iOS; estimate() lets us warn before filling up.

const PERSIST_KEY = 'persistGranted'

/**
 * Request eviction-resistant storage. Idempotent and cached — only the first
 * grant matters. Returns whether persistence is active.
 */
export async function requestPersist(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted?.()) {
    await setMeta(PERSIST_KEY, true)
    return true
  }
  const granted = await navigator.storage.persist()
  await setMeta(PERSIST_KEY, granted)
  return granted
}

export async function isPersisted(): Promise<boolean> {
  if (navigator.storage?.persisted) return navigator.storage.persisted()
  return (await getMeta<boolean>(PERSIST_KEY)) ?? false
}

export async function getStorageEstimate(): Promise<StorageEstimate> {
  let usageBytes = 0
  let quotaBytes = 0
  if (navigator.storage?.estimate) {
    const est = await navigator.storage.estimate()
    usageBytes = est.usage ?? 0
    quotaBytes = est.quota ?? 0
  }
  return { usageBytes, quotaBytes, persisted: await isPersisted() }
}

/** True if caching `bytes` more would push us past ~90% of quota. */
export function wouldExceedQuota(est: StorageEstimate, bytes: number): boolean {
  if (!est.quotaBytes) return false
  return est.usageBytes + bytes > est.quotaBytes * 0.9
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / Math.pow(1024, i)
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`
}
