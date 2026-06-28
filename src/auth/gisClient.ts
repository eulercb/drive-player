// Google Identity Services (GIS) token client wrapper.
//
// Client-side only — there is NO refresh token (that needs a backend holding a
// client secret). Access tokens last ~1h; we silently re-request while the tab
// is alive and surface a one-tap re-auth on 401 (see §3.4 of the build plan).

const GIS_SRC = 'https://accounts.google.com/gsi/client'
const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.appdata',
].join(' ')

// Re-request slightly before the real expiry to avoid racing a 401.
const EXPIRY_SKEW_MS = 60_000

interface TokenState {
  accessToken: string
  expiresAt: number // epoch ms
}

type Listener = (signedIn: boolean) => void

let scriptPromise: Promise<void> | null = null
let tokenClient: TokenClient | null = null
let current: TokenState | null = null
let pending: {
  resolve: (token: string) => void
  reject: (err: Error) => void
} | null = null
const listeners = new Set<Listener>()

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${src}"]`,
    )
    if (existing) {
      if (existing.dataset.loaded === 'true') resolve()
      else {
        existing.addEventListener('load', () => resolve())
        existing.addEventListener('error', () =>
          reject(new Error(`Failed to load ${src}`)),
        )
      }
      return
    }
    const el = document.createElement('script')
    el.src = src
    el.async = true
    el.defer = true
    el.addEventListener('load', () => {
      el.dataset.loaded = 'true'
      resolve()
    })
    el.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)))
    document.head.appendChild(el)
  })
}

async function ensureClient(): Promise<TokenClient> {
  if (tokenClient) return tokenClient
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  if (!clientId) {
    throw new Error(
      'Missing VITE_GOOGLE_CLIENT_ID. Copy .env.example to .env and fill it in.',
    )
  }
  if (!scriptPromise) scriptPromise = loadScript(GIS_SRC)
  await scriptPromise
  if (!window.google) throw new Error('GIS failed to initialize.')

  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES,
    callback: (resp) => {
      if (resp.error) {
        pending?.reject(new Error(resp.error_description || resp.error))
        pending = null
        return
      }
      current = {
        accessToken: resp.access_token,
        expiresAt: Date.now() + resp.expires_in * 1000,
      }
      notify(true)
      pending?.resolve(resp.access_token)
      pending = null
    },
    error_callback: (err) => {
      pending?.reject(new Error(err.message || err.type))
      pending = null
    },
  })
  return tokenClient
}

function notify(signedIn: boolean) {
  for (const l of listeners) l(signedIn)
}

function requestToken(prompt: '' | 'consent' | 'select_account'): Promise<string> {
  return new Promise((resolve, reject) => {
    ensureClient()
      .then((client) => {
        // Only one request in flight at a time.
        if (pending) {
          reject(new Error('A sign-in request is already in progress.'))
          return
        }
        pending = { resolve, reject }
        client.requestAccessToken({ prompt })
      })
      .catch(reject)
  })
}

/** Interactive sign-in (shows account chooser / consent the first time). */
export function signIn(): Promise<string> {
  return requestToken('')
}

/** Drop the in-memory token and notify listeners. Does not revoke remotely. */
export function signOut(): void {
  if (current) {
    try {
      window.google?.accounts.oauth2.revoke(current.accessToken)
    } catch {
      /* best-effort */
    }
  }
  current = null
  notify(false)
}

export function isSignedIn(): boolean {
  return current !== null && current.expiresAt > Date.now()
}

/**
 * Return a usable access token, silently re-requesting if missing or near
 * expiry. Throws if the user has never signed in this session (caller should
 * prompt interactive sign-in).
 */
export async function getAccessToken(): Promise<string> {
  if (current && current.expiresAt - EXPIRY_SKEW_MS > Date.now()) {
    return current.accessToken
  }
  // Try a silent refresh (prompt: '') — works while the GIS session is alive.
  return requestToken('')
}

/** Force an interactive re-auth, e.g. after a hard 401. */
export function reauth(): Promise<string> {
  current = null
  return requestToken('')
}

export function onAuthChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
