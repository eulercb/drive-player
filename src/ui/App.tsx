import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { Library } from './Library'
import { Player } from './Player'
import { Settings } from './Settings'

type Tab = 'library' | 'player' | 'settings'

export function App() {
  const ready = useStore((s) => s.ready)
  const signedIn = useStore((s) => s.signedIn)
  const bootstrap = useStore((s) => s.bootstrap)
  const currentFileId = useStore((s) => s.currentFileId)
  const syncError = useStore((s) => s.syncError)
  const [tab, setTab] = useState<Tab>('library')

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  // When a book starts playing, surface the player.
  useEffect(() => {
    if (currentFileId) setTab('player')
  }, [currentFileId])

  if (!ready) {
    return (
      <div className="splash">
        <h1>Drive Player</h1>
        <p>Loading…</p>
      </div>
    )
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Drive Player</h1>
        <span className={`dot ${signedIn ? 'on' : 'off'}`} title={signedIn ? 'Signed in' : 'Offline / signed out'} />
      </header>

      {syncError && (
        <div className="banner error" role="alert">
          {syncError}
        </div>
      )}

      <main className="content">
        {tab === 'library' && <Library />}
        {tab === 'player' && <Player />}
        {tab === 'settings' && <Settings />}
      </main>

      <nav className="tabbar">
        <button className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}>
          Library
        </button>
        <button
          className={tab === 'player' ? 'active' : ''}
          onClick={() => setTab('player')}
          disabled={!currentFileId}
        >
          Player
        </button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>
          Settings
        </button>
      </nav>
    </div>
  )
}
