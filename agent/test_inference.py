import json
import numpy as np
import tensorflow as tf
from PIL import Image

IMG_SIZE = 128

print("Loading model...")
model = tf.keras.models.load_model("isl_model.h5")

with open("labels.json", "r") as f:
    labels = json.load(f)

print("Ready ✅")

image_path = input("Enter image path: ")

img = Image.open(image_path).convert("RGB")
img = img.resize((IMG_SIZE, IMG_SIZE))

arr = np.array(img, dtype=np.float32) / 255.0
arr = np.expand_dims(arr, axis=0)

preds = model.predict(arr, verbose=0)[0]

idx = int(np.argmax(preds))
conf = float(preds[idx])

print()
print("Prediction:", labels[str(idx)])
print("Confidence:", f"{conf*100:.2f}%")