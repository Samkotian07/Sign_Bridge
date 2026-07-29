import { useState, useEffect, useCallback, useRef } from 'react'
import {
  LiveKitRoom,
  useParticipants,
  useTracks,
  useLocalParticipant,
  useDataChannel,
  useRoomContext,
  VideoTrack,
  useIsSpeaking,
  useConnectionState,
  RoomAudioRenderer,
} from '@livekit/components-react'
import { Track, ConnectionState } from 'livekit-client'
import '@livekit/components-styles'
import './Conference.css'

// ─── Root wrapper ───────────────────────────────────────────────────────────
export default function Conference({ token, serverUrl, roomName, identity, onLeave }) {
  return (
    <LiveKitRoom
      token={token}
      serverUrl={serverUrl}
      connect={true}
      audio={true}
      video={true}
      onDisconnected={onLeave}
    >
      <RoomAudioRenderer />
      <RoomUI roomName={roomName} identity={identity} onLeave={onLeave} />
    </LiveKitRoom>
  )
}

// ─── Main room UI ────────────────────────────────────────────────────────────
function RoomUI({ roomName, identity, onLeave }) {
  const connectionState = useConnectionState()
  const { localParticipant } = useLocalParticipant()
  const participants = useParticipants()

  // overlay: last 3 subtitles that auto-clear after 5s each
  const [overlay, setOverlay] = useState([])
  // history: full log of all subtitles, never cleared
  const [history, setHistory] = useState([])

  const [camEnabled, setCamEnabled]       = useState(true)
  const [micEnabled, setMicEnabled]       = useState(true)
  const [showParticipants, setShowParticipants] = useState(false)
  const [showHistory, setShowHistory]     = useState(false)
  const [inputText, setInputText]         = useState('')
  const inputRef  = useRef(null)
  const historyEndRef = useRef(null)

  // Data channel — for sending subtitles manually (Phase 2)
  const { send: sendSubtitle } = useDataChannel('subtitles')

  // Get raw room object to listen for ALL data messages including from the agent
  const room = useRoomContext()

  // Listen directly on the LiveKit room object
  // useDataChannel('subtitles') misses agent messages in some SDK versions
  // room.on('dataReceived') catches everything regardless of sender
  useEffect(() => {
    if (!room) return

    const handleData = (payload, participant, kind, topic) => {
      // Only handle 'subtitles' topic — ignore everything else
      if (topic && topic !== 'subtitles') return

      const text = new TextDecoder().decode(payload)
      if (!text.trim()) return

      // sender identity — agent messages come as participant object
      const from = participant?.identity ?? 'SignBridge'
      const id   = Date.now() + Math.random()
      const ts   = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      const entry = { id, text, from, ts }

      // Add to persistent history log
      setHistory(prev => [...prev, entry])

      // Add to overlay (max 3 visible at once)
      setOverlay(prev => [...prev, entry].slice(-3))

      // Auto-remove from overlay after 5 seconds
      setTimeout(() => {
        setOverlay(prev => prev.filter(s => s.id !== id))
      }, 5000)
    }

    room.on('dataReceived', handleData)
    return () => { room.off('dataReceived', handleData) }
  }, [room])

  // Auto-scroll history to bottom
  useEffect(() => {
    if (showHistory) {
      historyEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [history, showHistory])

  // Send subtitle via data channel
  const handleSend = useCallback(() => {
    const text = inputText.trim()
    if (!text) return
    const enc = new TextEncoder().encode(text)
    sendSubtitle(enc, { reliable: true, topic: 'subtitles' })

    // Also show locally in overlay + history (own messages don't loop back)
    const id   = Date.now() + Math.random()
    const ts   = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const entry = { id, text, from: identity, ts, isSelf: true }
    setHistory(prev => [...prev, entry])
    setOverlay(prev => [...prev, entry].slice(-3))
    setTimeout(() => setOverlay(prev => prev.filter(s => s.id !== id)), 5000)

    setInputText('')
    inputRef.current?.focus()
  }, [inputText, sendSubtitle, identity])

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const toggleCamera = useCallback(async () => {
    await localParticipant?.setCameraEnabled(!camEnabled)
    setCamEnabled(v => !v)
  }, [localParticipant, camEnabled])

  const toggleMic = useCallback(async () => {
    await localParticipant?.setMicrophoneEnabled(!micEnabled)
    setMicEnabled(v => !v)
  }, [localParticipant, micEnabled])

  const connecting = connectionState !== ConnectionState.Connected
  const unreadCount = history.length

  return (
    <div className="conf">
      {/* Header */}
      <header className="conf-header">
        <div className="conf-brand">
          <div className="brand-dot" />
          <span className="brand-room">{roomName}</span>
          {connecting && <span className="connecting-badge">Connecting…</span>}
        </div>
        <div className="conf-header-right">
          {/* History toggle */}
          <button
            className={`icon-btn ${showHistory ? 'active' : ''}`}
            onClick={() => { setShowHistory(v => !v); setShowParticipants(false) }}
            title="Subtitle history"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <rect x="1" y="3" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.3"/>
              <path d="M4 7h8M4 10h5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
            </svg>
            {unreadCount > 0 && <span className="participant-count">{unreadCount}</span>}
          </button>

          {/* Participants toggle */}
          <button
            className={`icon-btn ${showParticipants ? 'active' : ''}`}
            onClick={() => { setShowParticipants(v => !v); setShowHistory(false) }}
            title="Participants"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <circle cx="6" cy="5" r="2.5" stroke="currentColor" strokeWidth="1.3"/>
              <path d="M1 14c0-2.761 2.239-4 5-4s5 1.239 5 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
              <circle cx="12" cy="5" r="1.8" stroke="currentColor" strokeWidth="1.2"/>
              <path d="M14.5 13c0-2-1.3-3.2-3-3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
            </svg>
            <span className="participant-count">{participants.length}</span>
          </button>

          <button className="leave-btn" onClick={onLeave}>
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M6 1H2a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h4M10 11l4-4-4-4M14 7.5H5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Leave
          </button>
        </div>
      </header>

      {/* Main area */}
      <div className="conf-body">
        <div className="video-area">
          <VideoGrid />
          <SubtitleLayer subtitles={overlay} />
        </div>

        {/* Subtitle history sidebar */}
        {showHistory && (
          <aside className="sidebar">
            <div className="sidebar-title">
              Subtitle history
              {history.length > 0 && (
                <button className="clear-btn" onClick={() => setHistory([])}>Clear</button>
              )}
            </div>
            <div className="history-list">
              {history.length === 0 && (
                <div className="history-empty">No subtitles yet</div>
              )}
              {history.map(s => (
                <div key={s.id} className={`history-item ${s.isSelf ? 'self' : ''}`}>
                  <div className="history-meta">
                    <span className="history-from">{s.isSelf ? 'You' : s.from}</span>
                    <span className="history-ts">{s.ts}</span>
                  </div>
                  <div className="history-text">{s.text}</div>
                </div>
              ))}
              <div ref={historyEndRef} />
            </div>
          </aside>
        )}

        {/* Participants sidebar */}
        {showParticipants && (
          <aside className="sidebar">
            <div className="sidebar-title">Participants</div>
            {participants.map(p => (
              <ParticipantListItem key={p.identity} participant={p} local={p.identity === identity} />
            ))}
          </aside>
        )}
      </div>

      {/* Subtitle input bar */}
      <div className="subtitle-input-bar">
        <div className="subtitle-input-wrap">
          <svg className="input-sub-icon" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <rect x="1" y="3" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.2"/>
            <path d="M4 7h8M4 10h5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          </svg>
          <input
            ref={inputRef}
            type="text"
            placeholder="Type a subtitle and press Enter to send to everyone…"
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={120}
          />
          <button
            className={`send-btn ${inputText.trim() ? 'active' : ''}`}
            onClick={handleSend}
            disabled={!inputText.trim()}
          >
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M13 7.5L2 2l2.5 5.5L2 13l11-5.5z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/>
            </svg>
            Send
          </button>
        </div>
      </div>

      {/* Controls */}
      <footer className="conf-controls">
        <div className="controls-left">
          <div className="room-info">
            <span className="room-label">Room</span>
            <span className="room-code" onClick={() => navigator.clipboard?.writeText(roomName)}>
              {roomName}
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{marginLeft:5}}>
                <rect x="4" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.1"/>
                <path d="M1 8V2a1 1 0 0 1 1-1h6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
              </svg>
            </span>
          </div>
        </div>

        <div className="controls-center">
          <ControlBtn
            icon={micEnabled ? <MicOnIcon/> : <MicOffIcon/>}
            label={micEnabled ? 'Mute' : 'Unmute'}
            active={micEnabled}
            onClick={toggleMic}
          />
          <ControlBtn
            icon={camEnabled ? <CamOnIcon/> : <CamOffIcon/>}
            label={camEnabled ? 'Stop video' : 'Start video'}
            active={camEnabled}
            onClick={toggleCamera}
          />
        </div>

        <div className="controls-right">
          <div className="phase-badge">Phase 2 — Data channel</div>
        </div>
      </footer>
    </div>
  )
}

// ─── Video grid ───────────────────────────────────────────────────────────────
function VideoGrid() {
  const trackRefs = useTracks(
    [{ source: Track.Source.Camera, withPlaceholder: true }],
    { onlySubscribed: false }
  )

  const count = trackRefs.length
  const gridClass = count <= 1 ? 'grid-1' : count === 2 ? 'grid-2' : count <= 4 ? 'grid-4' : 'grid-many'

  return (
    <div className={`video-grid ${gridClass}`}>
      {trackRefs.map(tr => (
        <ParticipantTile key={tr.publication?.trackSid ?? tr.participant.identity} trackRef={tr} />
      ))}
    </div>
  )
}

// ─── Single tile ─────────────────────────────────────────────────────────────
function ParticipantTile({ trackRef }) {
  const participant = trackRef.participant
  const isSpeaking = useIsSpeaking(participant)
  const isCam = trackRef.publication?.source === Track.Source.Camera
  const isLocal = trackRef.participant.isLocal

  return (
    <div className={`tile ${isSpeaking ? 'speaking' : ''} ${isLocal ? 'local-tile' : ''}`}>
      {trackRef.publication && !trackRef.publication.isMuted ? (
        <VideoTrack
          trackRef={trackRef}
          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }}
        />
      ) : (
        <div className="tile-avatar">
          <span>{participant.identity?.[0]?.toUpperCase() ?? '?'}</span>
        </div>
      )}

      <div className="tile-overlay">
        <div className="tile-name">
          {isLocal ? `${participant.identity} (you)` : participant.identity}
        </div>
        {isSpeaking && (
          <div className="speaking-indicator">
            <span/><span/><span/>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Subtitle layer ──────────────────────────────────────────────────────────
function SubtitleLayer({ subtitles }) {
  if (!subtitles.length) return null
  return (
    <div className="subtitle-layer">
      {subtitles.map(s => (
        <div key={s.id} className="subtitle-pill">
          <span className="subtitle-from">{s.from}:</span>
          <span className="subtitle-text">{s.text}</span>
        </div>
      ))}
    </div>
  )
}

// ─── Participant sidebar item ─────────────────────────────────────────────────
function ParticipantListItem({ participant, local }) {
  const isSpeaking = useIsSpeaking(participant)
  return (
    <div className={`participant-item ${isSpeaking ? 'speaking' : ''}`}>
      <div className="participant-avatar">
        {participant.identity?.[0]?.toUpperCase() ?? '?'}
      </div>
      <span className="participant-name">
        {participant.identity}{local ? ' (you)' : ''}
      </span>
      {isSpeaking && <div className="mic-active" />}
    </div>
  )
}

// ─── Control button ──────────────────────────────────────────────────────────
function ControlBtn({ icon, label, active, onClick, variant = 'default', title }) {
  return (
    <button
      className={`ctrl-btn ${active ? 'on' : 'off'} ${variant}`}
      onClick={onClick}
      title={title ?? label}
    >
      <span className="ctrl-icon">{icon}</span>
      <span className="ctrl-label">{label}</span>
    </button>
  )
}

// ─── Icons ───────────────────────────────────────────────────────────────────
const MicOnIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
    <rect x="6" y="1" width="6" height="10" rx="3" stroke="currentColor" strokeWidth="1.4"/>
    <path d="M3 9a6 6 0 0 0 12 0M9 15v2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
)
const MicOffIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
    <path d="M3 3l12 12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    <path d="M9.5 1.2A3 3 0 0 1 12 4v4M6 6v3a3 3 0 0 0 4.5 2.6M3 9a6 6 0 0 0 9.9 4.6M9 15v2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
)
const CamOnIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
    <rect x="1" y="4" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.4"/>
    <path d="M13 8l4-2v6l-4-2V8z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/>
  </svg>
)
const CamOffIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
    <path d="M2 2l14 14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    <path d="M5.5 4H11a2 2 0 0 1 2 2v1M13 10v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V6a2 2 0 0 1 1-1.7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    <path d="M13 8l4-2v6l-4-2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
)
const SubIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
    <rect x="1" y="4" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.4"/>
    <path d="M4 9h10M4 12h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
)
