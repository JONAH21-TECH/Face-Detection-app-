# Face Detector: mobile web app for an Ultralytics endpoint

A mobile-first, installable web app (PWA). The user takes or chooses a photo, a small Vercel server sends it to your
Ultralytics dedicated endpoint, and the app draws a box around each detection with its confidence.

## Why there is a server
The endpoint needs an API key. If the phone app called it directly, the key would be inside the app where anyone can
copy it. Instead the key lives only in Vercel as an environment variable; the browser talks to `/api/detect` on your
own site and never sees the key.

## Deploy on Vercel
1. Put these files at the root of a GitHub repository (so `vercel.json`, `api/` and `public/` are at the top level) and push to `main`.
2. In Vercel, import the repository. Use a lowercase project name.
3. Before or after the first deploy, open **Project Settings > Environment Variables** and add:
   - `ULTRALYTICS_ENDPOINT_URL` = your endpoint address, for example `https://predict-....run.app`
   - `ULTRALYTICS_API_KEY` = the API key the endpoint was created with (Ultralytics Platform > Settings > API Keys)
4. Redeploy (Deployments > the three dots > Redeploy) so the variables take effect.
Never commit the key to GitHub. `.env` is already in `.gitignore`.

## Install on a phone
Open your Vercel address in Chrome (Android) or Safari (iPhone), then choose Install app or Add to Home Screen.
The camera button opens the phone camera; Choose image opens the gallery.

## Run locally
```
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
set ULTRALYTICS_ENDPOINT_URL=https://predict-....run.app
set ULTRALYTICS_API_KEY=your-key
python app.py
```
Open http://127.0.0.1:5000 (macOS/Linux: use `export` instead of `set`).

## Tests
```
python -m pip install pytest pillow
python -m pytest
```
The tests use fake upstream responses; they do not call the real endpoint or need your key.

## Notes
- The first request after the endpoint has been idle can take about 30 seconds while it starts.
- The server accepts JPEG, PNG and WebP images up to 4 MB. The app shrinks photos to 1024 px before uploading.
- Anyone who has your site address can use it, which uses your endpoint. Do not share the link widely, and stop the
  Ultralytics deployment when you are finished.
- The app shows whatever class names the model returns.
- Photos are sent to the model service and are not stored by this app. Only photograph people who agree to it.
