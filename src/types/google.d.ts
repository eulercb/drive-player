// Minimal ambient declarations for the Google libraries we load at runtime
// from the CDN: Google Identity Services (GIS) token client, the gapi loader,
// and the Google Picker API. We only declare the surface we actually use.

export {}

declare global {
  interface Window {
    google?: GoogleNamespace
    gapi?: Gapi
  }

  interface GoogleNamespace {
    accounts: {
      oauth2: {
        initTokenClient(config: TokenClientConfig): TokenClient
        revoke(token: string, done?: () => void): void
      }
    }
    picker: PickerNamespace
  }

  interface TokenClientConfig {
    client_id: string
    scope: string
    prompt?: '' | 'none' | 'consent' | 'select_account'
    callback: (response: TokenResponse) => void
    error_callback?: (error: { type: string; message?: string }) => void
  }

  interface TokenResponse {
    access_token: string
    expires_in: number
    scope: string
    token_type: string
    error?: string
    error_description?: string
  }

  interface TokenClient {
    requestAccessToken(overrideConfig?: { prompt?: string }): void
  }

  interface Gapi {
    load(api: string, callback: () => void): void
  }

  // --- Picker (only the builder surface we use) ---
  interface PickerNamespace {
    PickerBuilder: PickerBuilderCtor
    DocsView: DocsViewCtor
    ViewId: { DOCS: string }
    Action: { PICKED: string; CANCEL: string }
    Response: { ACTION: string; DOCUMENTS: string }
    Document: {
      ID: string
      NAME: string
      SIZE_BYTES: string
      MIME_TYPE: string
    }
    Feature: { MULTISELECT_ENABLED: string }
  }

  interface PickerBuilderCtor {
    new (): PickerBuilder
  }

  interface PickerBuilder {
    addView(view: DocsView | string): PickerBuilder
    setOAuthToken(token: string): PickerBuilder
    setDeveloperKey(key: string): PickerBuilder
    setAppId(appId: string): PickerBuilder
    enableFeature(feature: string): PickerBuilder
    setCallback(cb: (data: PickerResponse) => void): PickerBuilder
    setTitle(title: string): PickerBuilder
    build(): Picker
  }

  interface Picker {
    setVisible(visible: boolean): void
  }

  interface DocsViewCtor {
    new (viewId?: string): DocsView
  }

  interface DocsView {
    setIncludeFolders(include: boolean): DocsView
    setSelectFolderEnabled(enabled: boolean): DocsView
    setMimeTypes(mimeTypes: string): DocsView
    setMode(mode: string): DocsView
  }

  interface PickerResponse {
    action: string
    docs?: PickerDoc[]
  }

  interface PickerDoc {
    id: string
    name: string
    sizeBytes?: number
    mimeType?: string
  }
}
