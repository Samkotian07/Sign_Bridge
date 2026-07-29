import { useState } from 'react'
import Lobby from './components/Lobby.jsx'
import Conference from './components/Conference.jsx'

export default function App() {
  const [session, setSession] = useState(null)
  // session = { token, roomName, identity, serverUrl }

  if (session) {
    return (
      <Conference
        token={session.token}
        serverUrl={session.serverUrl}
        roomName={session.roomName}
        identity={session.identity}
        onLeave={() => setSession(null)}
      />
    )
  }

  return <Lobby onJoin={setSession} />
}
