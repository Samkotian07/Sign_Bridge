import express from 'express'
import cors from 'cors'
import { AccessToken } from 'livekit-server-sdk'
import { config } from 'dotenv'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

config({ path: join(dirname(fileURLToPath(import.meta.url)), '../.env') })

const app = express()
app.use(cors())
app.use(express.json())

const PORT = 4000
const LIVEKIT_API_KEY    = process.env.LIVEKIT_API_KEY
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET
const LIVEKIT_URL        = process.env.LIVEKIT_URL

if (!LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || !LIVEKIT_URL) {
  console.error('❌  Missing env vars. Copy .env.example to .env and fill in your LiveKit credentials.')
  process.exit(1)
}

// POST /api/token
// Body: { roomName: string, identity: string }
// Returns: { token: string, serverUrl: string }
app.post('/api/token', async (req, res) => {
  const { roomName, identity } = req.body

  if (!roomName || !identity) {
    return res.status(400).json({ error: 'roomName and identity are required' })
  }

  try {
    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity,
      ttl: '2h',
    })
    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,   // needed for subtitle data channel
    })

    const token = await at.toJwt()
    console.log(`✓ Token issued → room: ${roomName}, identity: ${identity}`)
    res.json({ token, serverUrl: LIVEKIT_URL })
  } catch (err) {
    console.error('Token generation error:', err)
    res.status(500).json({ error: 'Token generation failed' })
  }
})

// Health check
app.get('/api/health', (_, res) => res.json({ ok: true }))

app.listen(PORT, () => {
  console.log(`\n SignBridge token server`)
  console.log(`   Listening on http://localhost:${PORT}`)
  console.log(`   LiveKit URL: ${LIVEKIT_URL}\n`)
})
