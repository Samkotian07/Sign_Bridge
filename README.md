# SignBridge

SignBridge is a real-time Indian Sign Language (ISL) video-conferencing prototype. It combines a React/LiveKit video room, shared subtitle messaging, and a Python LiveKit agent that can recognise signs from participant video and publish the predictions as subtitles.

## Features

- Multi-participant video and audio rooms powered by LiveKit
- Camera and microphone controls
- Manual, room-wide subtitle messages over a LiveKit data channel
- Subtitle overlay (the three newest messages) and persistent subtitle history
- Participant list, active-speaker indicator, and room-name copy control
- Optional Python recognition agent that samples video frames and publishes confident ISL predictions

## Architecture

```text
Browser (React + Vite) -- POST /api/token --> Express token server
        |                                              |
        +-------------- LiveKit room <-----------------+
                          ^          ^
                          |          |
                 video/audio     subtitles data channel
                                     │
                           Python ISL recognition agent
```

## Prerequisites

- Node.js 18 or later
- Python 3.10+ (only for the recognition agent)
- A LiveKit Cloud project, or a self-hosted LiveKit server

## Configuration

Create a `.env` file in the project root. Do not commit it.

```env
LIVEKIT_API_KEY=your_api_key
LIVEKIT_API_SECRET=your_api_secret
LIVEKIT_URL=wss://your-project.livekit.cloud
```

For LiveKit Cloud, create a project and copy these values from its project settings. `LIVEKIT_URL` must use the WebSocket (`wss://`) URL.

## Run locally

Install and start the token server:

```bash
cd server
npm install
npm run dev
```

In another terminal, install and start the frontend:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`, enter a room name and display name, then allow browser camera and microphone access. To test a call, open a second tab or browser profile, use the same room name, and choose a different display name.

The frontend proxies `/api` requests to the token server at `http://localhost:4000`.

## Subtitles

Enter text in the subtitle bar and press **Enter** or **Send** to share it with everyone in the room. Messages use the LiveKit data-channel topic `subtitles`; the newest three are shown over the video grid for five seconds and all messages remain in subtitle history until cleared.

## ISL recognition agent

The optional agent in `agent/` loads `isl_model.h5` and `labels.json`, subscribes to room video tracks, samples one frame about every 350 ms, and publishes a changed prediction only when its confidence is at least 65%.

```bash
cd agent
python -m venv .venv
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python agent.py dev
```

The agent reads the same root `.env` file as the token server. Its model settings are in `agent/agent.py`:

- `SAMPLE_INTERVAL` - inference cadence (default: `0.35` seconds)
- `CONFIDENCE_THRESHOLD` - minimum publication confidence (default: `0.65`)
- `SUBTITLE_TOPIC` - must remain `subtitles` unless the frontend is updated too
- `IMG_SIZE` - model input dimensions (default: `128`)

## Project structure

```text
slr-conference/
|-- frontend/             # Vite + React LiveKit client
|   `-- src/components/   # Lobby and conference UI
|-- server/               # Express endpoint for LiveKit access tokens
|-- agent/                # Python LiveKit ISL recognition worker and model files
|-- signs/                # Sign-related project assets
`-- .env                  # Local LiveKit credentials (not committed)
```

## Available commands

| Location | Command | Purpose |
| --- | --- | --- |
| `server/` | `npm run dev` | Start the token server with file watching |
| `server/` | `npm start` | Start the token server |
| `frontend/` | `npm run dev` | Start the Vite development server |
| `frontend/` | `npm run build` | Build the production frontend |
| `agent/` | `python agent.py dev` | Run the ISL recognition agent in development mode |

## Notes

- The token server grants participants permission to publish audio/video, subscribe, and publish subtitle data.
- Keep `LIVEKIT_API_SECRET` private; it belongs only in the server-side `.env` file.
- The recognition agent publishes to the same `subtitles` channel as manual messages, so no frontend change is needed to display its output.
