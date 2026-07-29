import tensorflow as tf
import json

print("TensorFlow:", tf.__version__)

model = tf.keras.models.load_model("isl_model.h5")

with open("labels.json", "r") as f:
    labels = json.load(f)

print("Model loaded successfully ✅")
print("Classes:", len(labels))