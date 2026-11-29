"""Detection proxy. Keeps the Ultralytics API key on the server and never sends it to the browser."""
import os

import requests
from flask import Flask, jsonify, request

app = Flask(__name__)
MAX_BYTES = 4 * 1024 * 1024  # Vercel functions accept request bodies up to about 4.5 MB
app.config["MAX_CONTENT_LENGTH"] = MAX_BYTES + 512 * 1024
UPSTREAM_CONNECT_TIMEOUT = 5
UPSTREAM_READ_TIMEOUT = 27  # cold starts of the endpoint can be slow; Vercel limit is set to 30 s


def settings():
    return os.environ.get("ULTRALYTICS_ENDPOINT_URL", "").strip().rstrip("/"), os.environ.get("ULTRALYTICS_API_KEY", "").strip()


def image_kind(data: bytes):
    """Identify the image from its first bytes instead of trusting the filename or content type."""
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def fail(message, status, **extra):
    resp = jsonify({"error": message})
    resp.status_code = status
    for k, v in extra.items():
        resp.headers[k] = str(v)
    return resp


@app.errorhandler(413)
def too_large(_):
    return fail("The image is too large. Use a smaller photo (under 4 MB).", 413)


@app.route("/api/health")
def health():
    url, key = settings()
    return jsonify({"status": "ok", "configured": bool(url and key)})


@app.route("/api/detect", methods=["POST"])
def detect():
    url, key = settings()
    if not url or not key:
        return fail("The server is not configured yet. Set ULTRALYTICS_ENDPOINT_URL and ULTRALYTICS_API_KEY in Vercel.", 503)
    upload = request.files.get("file")
    if upload is None:
        return fail("Send an image in the 'file' field.", 400)
    data = upload.read(MAX_BYTES + 1)
    if not data:
        return fail("The image file is empty.", 400)
    if len(data) > MAX_BYTES:
        return fail("The image is too large. Use a smaller photo (under 4 MB).", 413)
    kind = image_kind(data)
    if kind is None:
        return fail("Unsupported file. Use a JPEG, PNG or WebP image.", 415)
    try:
        conf = min(1.0, max(0.01, float(request.form.get("conf", "0.25"))))
    except ValueError:
        return fail("conf must be a number between 0.01 and 1.0.", 400)

    try:
        up = requests.post(
            f"{url}/predict",
            headers={"Authorization": f"Bearer {key}"},
            files={"file": ("image", data, kind)},
            data={"conf": conf, "iou": 0.5, "imgsz": 640},
            timeout=(UPSTREAM_CONNECT_TIMEOUT, UPSTREAM_READ_TIMEOUT),
        )
    except requests.Timeout:
        return fail("The model took too long to respond. It may be starting up, so try again in a few seconds.", 504)
    except requests.RequestException:
        return fail("Could not reach the detection service.", 502)

    if up.status_code == 429:
        return fail("The model is busy. Try again shortly.", 429, **{"Retry-After": up.headers.get("Retry-After", "5")})
    if up.status_code in (401, 403):
        return fail("The detection service rejected the server's API key. Check ULTRALYTICS_API_KEY in Vercel.", 502)
    if up.status_code == 413:
        return fail("The image is too large for the detection service.", 413)
    if up.status_code != 200:
        return fail(f"The detection service returned an error ({up.status_code}).", 502)

    try:
        body = up.json()
        image = body["images"][0]
        height, width = image["shape"][0], image["shape"][1]
        detections = [
            {"class": d.get("class"), "name": str(d.get("name", "object")), "confidence": float(d["confidence"]),
             "box": {k: float(d["box"][k]) for k in ("x1", "y1", "x2", "y2")}}
            for d in image.get("results", [])
        ]
    except (ValueError, KeyError, IndexError, TypeError):
        return fail("The detection service sent a response in an unexpected format.", 502)
    return jsonify({"width": width, "height": height, "detections": detections,
                    "task": body.get("metadata", {}).get("task", "detect"), "speed": image.get("speed", {})})
