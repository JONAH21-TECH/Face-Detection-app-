"""Stand-in for an Ultralytics dedicated endpoint, following the documented /predict contract. Test use only."""
import io, os
from flask import Flask, jsonify, request
from PIL import Image

app = Flask(__name__)
KEY = os.environ.get("MOCK_KEY", "secret-key")


@app.route("/predict", methods=["POST"])
def predict():
    if request.headers.get("Authorization") != f"Bearer {KEY}":
        return jsonify({"error": "invalid key"}), 401
    f = request.files.get("file")
    if f is None:
        return jsonify({"error": "no file"}), 400
    w, h = Image.open(io.BytesIO(f.read())).size
    conf = float(request.form.get("conf", 0.25))
    dets = [{"class": 0, "name": "face", "confidence": 0.93, "box": {"x1": w * .2, "y1": h * .2, "x2": w * .5, "y2": h * .6}},
            {"class": 0, "name": "face", "confidence": 0.41, "box": {"x1": w * .6, "y1": h * .3, "x2": w * .85, "y2": h * .65}},
            {"class": 1, "name": "mask", "confidence": 0.12, "box": {"x1": w * .1, "y1": h * .7, "x2": w * .3, "y2": h * .9}}]
    return jsonify({"images": [{"shape": [h, w], "results": [d for d in dets if d["confidence"] >= conf], "speed": {"inference": 12.0}}],
                    "metadata": {"imageCount": 1, "task": "detect"}})


if __name__ == "__main__":
    app.run(port=5055)
