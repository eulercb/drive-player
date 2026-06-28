import { getAccessToken } from '../auth/gisClient'
import type { PickedFile } from '../state/types'

// Google Picker. With drive.file scope, picking a file is what grants the app
// access to it (§2). Drive reports .m4b as video/mp4, so the view MUST include
// video/mp4 (and audio/*) or audiobooks are hidden (§3.2).

const GAPI_SRC = 'https://apis.google.com/js/api.js'
const PICK_MIME_TYPES = 'audio/mp4,audio/x-m4a,audio/m4b,video/mp4,audio/mpeg'

let gapiPromise: Promise<void> | null = null

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${src}"]`,
    )
    if (existing && existing.dataset.loaded === 'true') {
      resolve()
      return
    }
    const el = existing ?? document.createElement('script')
    el.src = src
    el.async = true
    el.defer = true
    el.addEventListener('load', () => {
      el.dataset.loaded = 'true'
      resolve()
    })
    el.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)))
    if (!existing) document.head.appendChild(el)
  })
}

async function ensurePicker(): Promise<void> {
  if (gapiPromise) return gapiPromise
  gapiPromise = (async () => {
    await loadScript(GAPI_SRC)
    if (!window.gapi) throw new Error('gapi failed to load')
    await new Promise<void>((resolve) => window.gapi!.load('picker', resolve))
  })()
  return gapiPromise
}

/**
 * Open the Google Picker and resolve with the chosen files (empty array if the
 * user cancels). Multi-select enabled.
 */
export async function openPicker(): Promise<PickedFile[]> {
  const apiKey = import.meta.env.VITE_GOOGLE_API_KEY
  const appId = import.meta.env.VITE_GOOGLE_APP_ID
  if (!apiKey) throw new Error('Missing VITE_GOOGLE_API_KEY')

  const token = await getAccessToken()
  await ensurePicker()
  const picker = window.google!.picker

  return new Promise<PickedFile[]>((resolve, reject) => {
    try {
      const view = new picker.DocsView(picker.ViewId.DOCS)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(false)
        .setMimeTypes(PICK_MIME_TYPES)

      const builder = new picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(token)
        .setDeveloperKey(apiKey)
        .enableFeature(picker.Feature.MULTISELECT_ENABLED)
        .setTitle('Choose audiobooks (.m4b)')
        .setCallback((data) => {
          if (data.action === picker.Action.PICKED) {
            const docs = data.docs ?? []
            resolve(
              docs.map((d) => ({
                fileId: d.id,
                name: d.name,
                size: d.sizeBytes ?? 0,
                mimeType: d.mimeType ?? 'video/mp4',
              })),
            )
          } else if (data.action === picker.Action.CANCEL) {
            resolve([])
          }
        })

      if (appId) builder.setAppId(appId)
      builder.build().setVisible(true)
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)))
    }
  })
}
