"""
SignBridge — Phase 3A Agent
============================
LiveKit agent that:
  1. Joins the room server-side
  2. Subscribes to every participant's video track
  3. Samples frames at ~3 FPS
  4. Runs MobileNetV2 ISL inference on each frame
  5. Publishes predicted sign text to the 'subtitles' data channel
     (same channel Phase 2 frontend is already listening to)

Run:
  python agent.py dev
"""

import asyncio
import json
import logging
import os
import time
from io import BytesIO

import numpy as np
from PIL import Image
from dotenv import load_dotenv

from livekit import rtc, api
from livekit.agents import JobContext, WorkerOptions, cli

# ── Load environment variables ────────────────────────────────────────────────
load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), '..', '.env'))

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s  %(levelname)-8s  %(message)s',
    datefmt='%H:%M:%S'
)
log = logging.getLogger('signbridge-agent')

# ── Config ────────────────────────────────────────────────────────────────────
MODEL_PATH  = os.path.join(os.path.dirname(__file__), 'isl_model.h5')
LABELS_PATH = os.path.join(os.path.dirname(__file__), 'labels.json')
IMG_SIZE    = 128          # must match training config
SAMPLE_INTERVAL = 0.35     # seconds between inference calls (~3 FPS)
CONFIDENCE_THRESHOLD = 0.65  # only publish if model is >65% confident
SUBTITLE_TOPIC = 'subtitles'  # must match Phase 2 frontend useDataChannel topic

# ── Load model once at startup ────────────────────────────────────────────────
log.info('Loading ISL model...')
try:
    import tensorflow as tf
    model = tf.keras.models.load_model(MODEL_PATH)
    log.info(f'Model loaded ✅  ({MODEL_PATH})')
except Exception as e:
    log.error(f'Failed to load model: {e}')
    raise

# ── Load label map ────────────────────────────────────────────────────────────
with open(LABELS_PATH, 'r') as f:
    label_map = json.load(f)  # {"0": "A", "1": "B", ...}
log.info(f'Labels loaded ✅  {len(label_map)} classes: {list(label_map.values())}')


# ── Frame → prediction ────────────────────────────────────────────────────────
def predict_frame(frame: rtc.VideoFrame) -> tuple[str, float]:
    """
    Convert a LiveKit VideoFrame (I420/YUV format from WebRTC) to RGB,
    run MobileNetV2 inference, return (predicted_label, confidence).

    LiveKit delivers frames as I420 (YUV planar) by default.
    We convert to ARGB first using the built-in rtc conversion,
    then strip the alpha channel to get RGB for the model.
    """
    # Convert frame to ARGB format (LiveKit built-in converter handles I420→ARGB)
    argb_frame = frame.convert(rtc.VideoBufferType.ARGB)

    # argb_frame.data is a flat bytes buffer: width * height * 4 bytes (A,R,G,B)
    buf = bytes(argb_frame.data)
    img = Image.frombytes('RGBA', (argb_frame.width, argb_frame.height), buf)
    img = img.convert('RGB').resize((IMG_SIZE, IMG_SIZE))

    arr = np.array(img, dtype=np.float32) / 255.0
    arr = np.expand_dims(arr, axis=0)   # (1, 128, 128, 3)

    preds      = model.predict(arr, verbose=0)[0]
    idx        = int(np.argmax(preds))
    confidence = float(preds[idx])
    label      = label_map.get(str(idx), '?')

    return label, confidence


# ── Per-track processing loop ─────────────────────────────────────────────────
async def process_video_track(
    track: rtc.Track,
    participant: rtc.RemoteParticipant,
    room: rtc.Room
) -> None:
    """
    Subscribes to one video track, samples frames at SAMPLE_INTERVAL,
    runs inference, and publishes results to the subtitle data channel.
    """
    identity = participant.identity
    log.info(f'Starting video processing for participant: {identity}')

    video_stream   = rtc.VideoStream(track)
    last_sample_ts = 0.0
    last_label     = None   # avoid re-publishing the same sign repeatedly

    async for event in video_stream:
        now = time.time()

        # Rate-limit: only process one frame every SAMPLE_INTERVAL seconds
        if now - last_sample_ts < SAMPLE_INTERVAL:
            continue
        last_sample_ts = now

        try:
            frame = event.frame
            label, confidence = predict_frame(frame)

            log.debug(f'[{identity}] → {label}  ({confidence*100:.1f}%)')

            # Log every prediction for debugging
            log.info(f'[{identity}] predicted={label} conf={confidence*100:.1f}%')

            # Only publish if confident and different from last prediction
            if confidence >= CONFIDENCE_THRESHOLD and label != last_label:
                last_label = label

                # Format: "sam: V" — identity of signer + recognised sign
                text    = f'{identity}: {label}'
                payload = text.encode('utf-8')

                # Publish to LiveKit data channel
                # topic must exactly match frontend useDataChannel / dataReceived filter
                await room.local_participant.publish_data(
                    payload,
                    reliable=True,
                    topic=SUBTITLE_TOPIC,
                )
                log.info(f'✅ Published subtitle → "{text}"  (conf: {confidence*100:.1f}%)')

        except Exception as e:
            log.warning(f'Frame processing error for {identity}: {e}')
            continue

    log.info(f'Video stream ended for participant: {identity}')


# ── Agent entrypoint ──────────────────────────────────────────────────────────
async def entrypoint(ctx: JobContext) -> None:
    """
    Called by LiveKit when the agent is dispatched to a room.
    Connects to the room and sets up track subscription handlers.
    """
    log.info(f'Agent joining room: {ctx.room.name}')
    await ctx.connect()

    room = ctx.room
    tasks: list[asyncio.Task] = []

    # ── Handle tracks that are already published when agent joins ─────────────
    for participant in room.remote_participants.values():
        for publication in participant.track_publications.values():
            if (publication.track and
                    publication.track.kind == rtc.TrackKind.KIND_VIDEO):
                task = asyncio.create_task(
                    process_video_track(publication.track, participant, room)
                )
                tasks.append(task)

    # ── Handle new tracks published after agent joins ─────────────────────────
    @room.on('track_subscribed')
    def on_track_subscribed(
        track: rtc.Track,
        publication: rtc.RemoteTrackPublication,
        participant: rtc.RemoteParticipant
    ) -> None:
        if track.kind == rtc.TrackKind.KIND_VIDEO:
            log.info(f'New video track from: {participant.identity}')
            task = asyncio.create_task(
                process_video_track(track, participant, room)
            )
            tasks.append(task)

    @room.on('track_unsubscribed')
    def on_track_unsubscribed(
        track: rtc.Track,
        publication: rtc.RemoteTrackPublication,
        participant: rtc.RemoteParticipant
    ) -> None:
        log.info(f'Track unsubscribed from: {participant.identity}')

    @room.on('participant_disconnected')
    def on_participant_disconnected(participant: rtc.RemoteParticipant) -> None:
        log.info(f'Participant left: {participant.identity}')

    log.info('SignBridge agent ready ✅  Watching for ISL signs...')

    # Keep the agent alive until the room closes
    await asyncio.gather(*tasks, return_exceptions=True)


# ── Entry point ───────────────────────────────────────────────────────────────
if __name__ == '__main__':
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            api_key=os.getenv('LIVEKIT_API_KEY'),
            api_secret=os.getenv('LIVEKIT_API_SECRET'),
            ws_url=os.getenv('LIVEKIT_URL'),
        )
    )
