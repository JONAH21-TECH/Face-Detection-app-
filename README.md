# Face Detector: on-device mobile web app (YOLO26)

An installable web app (PWA) that runs your trained YOLO26n model **inside the phone's browser**. Take a photo or use
the live camera, and the app draws a box around each detection. There is no server, no API key, and nothing is uploaded.

## About the model
- `model/exp-2.onnx` is `exp-2.pt` exported to ONNX (input 640x640, 1 class, about 9.4 MB).
- The trained class is named `Jonathan 0`. The app shows it as "Jonathan" (see `DISPLAY_NAMES` in `app.js`).
- It is a single-person detector: it finds the face it was trained on, not faces in general.

## Deploy on Vercel
1. Put these files at the **root** of a GitHub repository, with `index.html`, `vercel.json`, `vendor/` and `model/` at the top level, then commit to `main`.
2. In Vercel, import the repository with a lowercase project name. Framework Preset: **Other**. Leave Build Command and Output Directory empty.
3. Open the Vercel address on your phone (Chrome on Android, Safari on iPhone), then choose Install app or Add to Home Screen.
The camera needs HTTPS, which Vercel provides.

## Files
- `index.html`, `style.css`, `app.js` interface; `detect.js` image preparation and box decoding (letterbox, NMS)
- `vendor/` ONNX Runtime Web (WebAssembly) v1.22.0, `model/` the ONNX model
- `sw.js` caches the model and runtime after first use so the app works offline; `manifest.json` makes it installable

## Tests
```
node --test tests/detect.test.js          # box decoding, letterbox mapping, NMS
pip install ultralytics onnxruntime
python tests/parity_reference.py          # Python reference output for a fixed input
```
The browser result for the same input matched Python (same shape, sum, top score and box position).

## Limits
- Speed depends on the phone. On a desktop test it took about 0.25 to 0.35 seconds per image, so expect a few frames per second in live mode, slower on older phones.
- Detection quality depends on lighting, angle and distance compared with the training photos.
- Replacing the model: export a new ONNX file, give it a new name (for example `exp-3.onnx`), and update `MODEL_URL` in `app.js`; the files are cached for a year.
- Only photograph people who agree to it.
