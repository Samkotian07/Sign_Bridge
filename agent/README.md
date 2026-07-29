# SignBridge Agent — Phase 3A

Python LiveKit agent that performs real-time ISL sign recognition
and publishes results as subtitles to all room participants.

## Setup

### 1. Place your trained model files here
```
agent/
  isl_model.h5      ← download from Google Drive after Colab training
  labels.json       ← download from Google Drive after Colab training
  agent.py
  requirements.txt
```

### 2. Install dependencies
```bash
cd agent
pip install -r requirements.txt
```

### 3. Run the agent
```bash
python agent.py dev
```

The `dev` flag runs the agent in development mode — it connects to your
LiveKit cloud room and starts watching for participants automatically.

## How it works

```
Participant signs in video call
        ↓
Agent subscribes to their video track (rtc.VideoStream)
        ↓
Sample one frame every 350ms
        ↓
Resize to 128x128, normalise to [0,1]
        ↓
MobileNetV2 inference → predicted class + confidence
        ↓
If confidence > 85% and different from last prediction:
        ↓
Publish to LiveKit data channel (topic: 'subtitles')
        ↓
All participants see subtitle overlay in React UI
```

## Configuration (agent.py top section)

| Variable | Default | Description |
|---|---|---|
| SAMPLE_INTERVAL | 0.35s | How often to run inference (~3 FPS) |
| CONFIDENCE_THRESHOLD | 0.85 | Minimum confidence to publish |
| SUBTITLE_TOPIC | 'subtitles' | Must match frontend useDataChannel topic |
| IMG_SIZE | 128 | Must match training image size |

## Troubleshooting

**Model not found** — Make sure isl_model.h5 is in the same folder as agent.py

**Low accuracy** — Try lowering CONFIDENCE_THRESHOLD to 0.70 for testing

**No subtitles appearing** — Check SUBTITLE_TOPIC matches exactly what
Conference.jsx uses: `useDataChannel('subtitles')`
