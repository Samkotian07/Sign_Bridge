import { useState } from 'react'
import './Lobby.css'

export default function Lobby({ onJoin }) {
  const [roomName, setRoomName] = useState('')
  const [identity, setIdentity] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleJoin(e) {
    e.preventDefault()
    if (!roomName.trim() || !identity.trim()) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomName: roomName.trim(), identity: identity.trim() })
      })
      if (!res.ok) throw new Error('Token request failed')
      const data = await res.json()
      onJoin({
        token: data.token,
        serverUrl: data.serverUrl,
        roomName: roomName.trim(),
        identity: identity.trim()
      })
    } catch (err) {
      setError('Could not connect. Is the token server running?')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="lobby">
      <div className="lobby-bg">
        <div className="lobby-bg-orb orb1" />
        <div className="lobby-bg-orb orb2" />
        <div className="lobby-grid" />
      </div>

      <div className="lobby-content">
        <div className="lobby-brand">
          <div className="brand-icon">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
              <path d="M8 20V14M8 14V8M8 14H14M14 8V20M20 8V14M20 14C20 17.314 17.314 20 14 20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <span className="brand-name">SignBridge</span>
        </div>

        <div className="lobby-card">
          <div className="lobby-header">
            <h1>Join a room</h1>
            <p>Real-time sign language video conference</p>
          </div>

          <form className="lobby-form" onSubmit={handleJoin}>
            <div className="field">
              <label htmlFor="room">Room name</label>
              <div className="input-wrap">
                <svg className="input-icon" width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <rect x="1" y="3" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.2"/>
                  <path d="M5 7h6M5 9.5h4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
                </svg>
                <input
                  id="room"
                  type="text"
                  placeholder="e.g. isl-demo-room"
                  value={roomName}
                  onChange={e => setRoomName(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="name">Your name</label>
              <div className="input-wrap">
                <svg className="input-icon" width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="5" r="3" stroke="currentColor" strokeWidth="1.2"/>
                  <path d="M2 14c0-3.314 2.686-5 6-5s6 1.686 6 5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
                </svg>
                <input
                  id="name"
                  type="text"
                  placeholder="e.g. Arjun"
                  value={identity}
                  onChange={e => setIdentity(e.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>

            {error && <div className="lobby-error">{error}</div>}

            <button
              type="submit"
              className={`join-btn ${loading ? 'loading' : ''}`}
              disabled={loading || !roomName.trim() || !identity.trim()}
            >
              {loading ? (
                <>
                  <span className="btn-dots">
                    <span /><span /><span />
                  </span>
                  Connecting…
                </>
              ) : (
                <>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M2 8h12M9 4l5 4-5 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  Join room
                </>
              )}
            </button>
          </form>

          <div className="lobby-phases">
            <div className="phase active"><span>1</span>Video room</div>
            <div className="phase-sep" />
            <div className="phase"><span>2</span>Data channel</div>
            <div className="phase-sep" />
            <div className="phase"><span>3</span>AI + MediaPipe</div>
            <div className="phase-sep" />
            <div className="phase"><span>4</span>Intelligence</div>
          </div>
        </div>

        <p className="lobby-hint">
          Open in two tabs to test multi-participant
        </p>
      </div>
    </div>
  )
}
