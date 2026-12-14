# SignBridge

SignBridge is a real-time Indian Sign Language (ISL) video-conferencing prototype. It combines a React/LiveKit video room, shared subtitle messaging, and a Python LiveKit agent that recognises ISL fingerspelling from participant video and publishes the predictions as subtitles.

> **Status:** research prototype. Recognition currently covers ISL fingerspelling (A to Z) only. See [Results](#results) and [Limitations](#limitations) before relying on the numbers.

## Features

- Multi-participant video and audio rooms powered by LiveKit
- Camera and microphone controls
- Manual, room-wide subtitle messages over a LiveKit data channel
- Subtitle overlay (the three newest messages) and persistent subtitle history
- Participant list, active-speaker indicator, and room-name copy control
- Optional Python recognition agent that samples video frames and publishes confident ISL predictions

## Architecture

```
Browser (React + Vite) -- POST /api/token --> Express token server
        |                                              |
        +-------------- LiveKit room <-----------------+
                          ^          ^
                          |          |
                 video/audio     subtitles data channel
                                     │
                           Python ISL recognition agent
```

### Recognition pipeline

```
Signer's video track
  -> sample one frame every 350 ms
  -> convert WebRTC I420/YUV frame to RGB
  -> resize to 128 x 128, scale pixels to [0, 1]
  -> MobileNetV2 classifier (softmax over the label set)
  -> confidence gate + changed-label check
  -> publish "identity: LABEL" on the `subtitles` data channel topic
```

WebRTC delivers frames as I420 (planar YUV), not RGB. The agent converts each frame with `frame.convert(rtc.VideoBufferType.ARGB)` before passing it to Pillow. Reading the raw buffer as RGBA fails with `not enough image data`.

## Dataset

The classifier is trained on an ISL fingerspelling image dataset of static hand-gesture images.

| Property | Value |
|---|---|
| Source | `<ADD_DATASET_URL>` |
| Task | Single-image classification of ISL fingerspelling |
| Image format | 128 x 128 px, RGB, JPEG |
| Classes in the current model | 26 (letters A to Z) |
| Approx. images per class | about 1,200 |
| Split | 80% train / 10% validation / 10% test, shuffled per class, seed 42 |
| Test images | 3,215 |

An earlier experiment used a 35-class version of the same data (A to Z plus numerals 1 to 9, 42,745 images, no numeral 0). The numerals were dropped from the current model.

### Datasets reviewed

These were looked at while choosing training data. Only the dataset in the table above was used to train the shipped model.

| Dataset | Content | Link | Used for training |
|---|---|---|---|
| ISL fingerspelling set (this project) | A to Z (+ 1 to 9 in the earlier run) | (https://www.kaggle.com/datasets/rushilverma07/indian-sign-language-alphabet-dataset) | Yes |
| ISL Alphabet Dataset (ayeshatasnim-h) | ISL alphabet images | https://github.com/ayeshatasnim-h/Indian-Sign-Language-dataset | No |
| RealSign ISL Dataset (PES University) | Fingerspelled ISL alphabets, multiple signers | https://github.com/RealSign62/RealSign-Indian-Sign-Language-Dataset | No |
| ISL Fingerspelling Image Dataset (IEEE DataPort) | 35 classes, about 400 images each, subscription required | https://ieee-dataport.org/documents/isl-fingerspelling-image-dataset | No |
| ISLRTC ISL Dictionary videos | Phrase-level sign videos | https://drive.google.com/drive/folders/1U-Pr4r1-cupgNOOq9NH_uTsQnPSVEKco | No (reference and demo material) |

### Augmentation

Applied to the training split only. Validation and test images are rescaled and nothing else.

| Transform | Setting |
|---|---|
| Rotation | up to 15 degrees |
| Width / height shift | 10% |
| Shear | 0.08 |
| Zoom | 15% |
| Horizontal flip | on (left and right hand signers) |
| Brightness | 0.7 to 1.3 |

## Model and training

MobileNetV2 with ImageNet weights, trained in two phases on Google Colab (T4 GPU).

| Setting | Phase 1 (frozen base) | Phase 2 (fine-tune) |
|---|---|---|
| Trainable layers | New classification head only | Top 30 base layers + head |
| Optimiser | Adam | Adam |
| Learning rate | 1e-3 | 1e-4 |
| Max epochs | 10 | 20 |
| Early stopping (val accuracy) | patience 4 | patience 6 |
| LR schedule | ReduceLROnPlateau | ReduceLROnPlateau |
| Batch size | 32 | 32 |
| Loss | Categorical cross-entropy | Categorical cross-entropy |

Classification head: `GlobalAveragePooling2D -> BatchNormalization -> Dense(256, ReLU) -> Dropout(0.4) -> Dense(128, ReLU) -> Dropout(0.3) -> Dense(num_classes, softmax)`.

Outputs are `isl_model.h5` and `labels.json` (class index to label map). Both must come from the same training run. A mismatched pair gives silently wrong labels.

## Results

### Held-out test set (26 classes, 3,215 images)

| Metric | Value |
|---|---|
| Accuracy | 100.00% |
| Test loss | 0.0000 |
| Precision / Recall / F1 (macro and weighted) | 1.00 / 1.00 / 1.00 |
| Misclassifications | 0 (confusion matrix is fully diagonal) |
| Batch inference time | 67 ms per step on Colab T4 (batch of 32) |

<details>
<summary>Per-class support (every class scored precision 1.00, recall 1.00, F1 1.00)</summary>

| Class | Support | Class | Support | Class | Support |
|---|---|---|---|---|---|
| A | 120 | J | 120 | S | 120 |
| B | 120 | K | 123 | T | 120 |
| C | 146 | L | 120 | U | 121 |
| D | 120 | M | 121 | V | 129 |
| E | 120 | N | 120 | W | 120 |
| F | 121 | O | 145 | X | 120 |
| G | 120 | P | 120 | Y | 120 |
| H | 123 | Q | 120 | Z | 124 |
| I | 142 | R | 120 | | |

</details>

### Live webcam test (informal)

Run inside an active SignBridge room with a normal indoor background and overhead lighting.

| Check | Result |
|---|---|
| Signs tried | 10 |
| Recognised correctly | 6 of 10 (V, W, A, K, L, Q) |
| Live recognition rate | 60% |
| Subtitles while not signing | 0 |
| Time from sign to subtitle | under 1 second to about 2 seconds |

This is a small manual check by one signer, not a benchmark. Treat the 60% as an indication of the gap between test-set and live performance, not a measured accuracy.

## Limitations

- **Domain shift.** The test set shares the clean, consistent conditions of the training images. The drop from 100% to 60% live shows that test accuracy overstates real video-call performance.
- **Signer independence is unverified.** The dataset does not document how many signers it contains. If the same signers appear in train and test splits, the 100% figure partly reflects familiarity with those hands.
- **Static signs only.** Fingerspelling letters are recognised frame by frame. Words, phrases, and motion-based signs are not supported.
- **Single frame decisions.** The agent classifies one frame at a time, so transitional hand shapes can produce wrong letters.
- **Small live sample.** The live result comes from 10 signs and one signer.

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

Open http://localhost:3000, enter a room name and display name, then allow browser camera and microphone access. To test a call, open a second tab or browser profile, use the same room name, and choose a different display name.

The frontend proxies `/api` requests to the token server at http://localhost:4000.

## Subtitles

Enter text in the subtitle bar and press Enter or Send to share it with everyone in the room. Messages use the LiveKit data-channel topic `subtitles`. The newest three are shown over the video grid for five seconds, and all messages remain in subtitle history until cleared.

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

| Setting | Default | Purpose |
|---|---|---|
| `SAMPLE_INTERVAL` | 0.35 s | Inference cadence |
| `CONFIDENCE_THRESHOLD` | 0.65 | Minimum confidence to publish |
| `SUBTITLE_TOPIC` | `subtitles` | Must match the frontend unless both are changed |
| `IMG_SIZE` | 128 | Model input size, must match training |

## Project structure

```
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
|---|---|---|
| `server/` | `npm run dev` | Start the token server with file watching |
| `server/` | `npm start` | Start the token server |
| `frontend/` | `npm run dev` | Start the Vite development server |
| `frontend/` | `npm run build` | Build the production frontend |
| `agent/` | `python agent.py dev` | Run the ISL recognition agent in development mode |

## Roadmap

- Consecutive-frame stability filtering before a subtitle is published
- Hand-presence gate so inference only runs when a hand is visible
- Signer-independent evaluation on signers absent from training
- Word and phrase level recognition with sequence models
- Benchmark against a multimodal vision model on the same live test protocol

## Notes

- The token server grants participants permission to publish audio/video, subscribe, and publish subtitle data.
- Keep `LIVEKIT_API_SECRET` private. It belongs only in the server-side `.env` file.
- The recognition agent publishes to the same `subtitles` channel as manual messages, so no frontend change is needed to display its output.

## References

- M. Sandler, A. Howard, M. Zhu, A. Zhmoginov, L.-C. Chen. *MobileNetV2: Inverted Residuals and Linear Bottlenecks.* CVPR 2018.
- W3C WebRTC Working Group. *WebRTC 1.0: Real-Time Communication Between Browsers.* https://www.w3.org/TR/webrtc/
