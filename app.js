"use strict";
const $ = id => document.getElementById(id);
const MODEL_URL = "/model/exp-2.onnx";
// The trained class is named "Jonathan 0"; the trailing number is dropped for display.
const DISPLAY_NAMES = ["Jonathan"];
const COLORS = ["#22C3A6", "#F2B01E", "#E4572E", "#3A8FB7"];
const DECODE_CONF = 0.10, IOU = 0.5, MAX_PHOTO_SIDE = 1280;
const S = { mode: "photo", dets: [], work: null, stream: null, facing: "user", live: false, busy: false };
let session = null, loading = null;

function setStatus(text, isError) { const el = $("status"); el.hidden = !text; el.textContent = text || ""; el.classList.toggle("error", !!isError); }
const nameOf = d => DISPLAY_NAMES[d.class] || ("class " + d.class);

/* ---------- model ---------- */
function getSession() {
  if (session) return Promise.resolve(session);
  if (!loading) {
    $("modelStatus").textContent = "Loading the model (about 10 MB)...";
    ort.env.wasm.wasmPaths = "/vendor/"; ort.env.wasm.numThreads = 1;
    loading = ort.InferenceSession.create(MODEL_URL, { executionProviders: ["wasm"], graphOptimizationLevel: "all" })
      .then(s => { session = s; $("modelStatus").textContent = "Model ready. It runs on your device and works offline."; return s; })
      .catch(() => { loading = null; $("modelStatus").textContent = "The model could not be loaded."; throw new Error("Could not load the model. Check your connection and try again."); });
  }
  return loading;
}

const lb = document.createElement("canvas"); lb.width = lb.height = Detect.SIZE;
const lbx = lb.getContext("2d", { willReadFrequently: true });
async function infer(source, w, h) {
  const s = await getSession(), p = Detect.letterboxParams(w, h);
  lbx.fillStyle = "rgb(114,114,114)"; lbx.fillRect(0, 0, lb.width, lb.height);
  lbx.imageSmoothingQuality = "high"; lbx.drawImage(source, 0, 0, w, h, p.left, p.top, p.nw, p.nh);
  const input = new ort.Tensor("float32", Detect.toCHW(lbx.getImageData(0, 0, lb.width, lb.height).data), [1, 3, lb.height, lb.width]);
  const out = (await s.run({ [s.inputNames[0]]: input }))[s.outputNames[0]];
  return Detect.decode(out.data, out.dims, { conf: DECODE_CONF, iou: IOU, params: p, width: w, height: h });
}

/* ---------- drawing and results ---------- */
const shown = () => S.dets.filter(d => d.confidence >= Number($("conf").value) / 100);
function drawBoxes(ctx, W, H, mirror) {
  const lw = Math.max(3, Math.round(W / 200)), fs = Math.max(14, Math.round(W / 24));
  ctx.lineWidth = lw; ctx.font = "700 " + fs + "px Calibri, Arial, sans-serif"; ctx.textBaseline = "top";
  shown().forEach(d => {
    let x1 = d.x1, x2 = d.x2; if (mirror) { x1 = W - d.x2; x2 = W - d.x1; }
    const col = COLORS[d.class % COLORS.length], label = nameOf(d) + " " + Math.round(d.confidence * 100) + "%";
    const tw = ctx.measureText(label).width + 10, th = fs + 8, ly = d.y1 - th >= 0 ? d.y1 - th : d.y1;
    ctx.strokeStyle = col; ctx.strokeRect(x1, d.y1, x2 - x1, d.y2 - d.y1);
    ctx.fillStyle = col; ctx.fillRect(x1, ly, tw, th); ctx.fillStyle = "#0E1428"; ctx.fillText(label, x1 + 5, ly + 4);
  });
}
function renderList() {
  const items = shown().sort((a, b) => b.confidence - a.confidence), list = $("list"); list.textContent = "";
  $("summary").textContent = items.length ? items.length + (items.length === 1 ? " match" : " matches") : "No match at this confidence";
  items.forEach(d => {
    const li = document.createElement("li"), left = document.createElement("span"), sw = document.createElement("span"), pct = document.createElement("b");
    sw.className = "sw"; sw.style.background = COLORS[d.class % COLORS.length]; left.append(sw, nameOf(d));
    pct.textContent = Math.round(d.confidence * 100) + "%"; li.append(left, pct); list.append(li);
  });
}
function renderPhoto() {
  if (!S.work) return;
  const c = $("canvas"); c.width = S.work.width; c.height = S.work.height;
  const ctx = c.getContext("2d"); ctx.drawImage(S.work, 0, 0); drawBoxes(ctx, c.width, c.height, false); renderList();
}
$("conf").addEventListener("input", () => { $("confVal").textContent = $("conf").value + "%"; if (S.mode === "photo") renderPhoto(); else renderList(); });

/* ---------- photo mode ---------- */
async function bitmapOf(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { return await createImageBitmap(file); }
}
async function analysePhoto(file) {
  if (S.busy) return; S.busy = true;
  try {
    if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
    setStatus("Preparing photo...");
    let bmp; try { bmp = await bitmapOf(file); } catch { throw new Error("That file could not be read as an image. Try another photo."); }
    const k = Math.min(1, MAX_PHOTO_SIDE / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const work = document.createElement("canvas"); work.width = w; work.height = h; work.getContext("2d").drawImage(bmp, 0, 0, w, h);
    S.work = work; S.dets = []; $("stage").hidden = false; $("controls").hidden = true; renderPhoto();
    setStatus($("modelStatus").textContent.startsWith("Model ready") ? "Analysing..." : "Loading the model and analysing. The first time takes a few seconds.");
    const t0 = performance.now(); S.dets = await infer(work, w, h); const ms = Math.round(performance.now() - t0);
    setStatus(""); $("controls").hidden = false; renderPhoto();
    $("perf").hidden = false; $("perf").textContent = "Analysed in " + ms + " ms on this device.";
  } catch (e) { setStatus(e.message, true); } finally { S.busy = false; }
}
["camera", "gallery"].forEach(id => $(id).addEventListener("change", e => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) analysePhoto(f); }));

/* ---------- live camera mode ---------- */
async function startLive() {
  if (S.live) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setStatus("This browser cannot open the camera here. Use Photo mode instead.", true); return; }
  try {
    setStatus("Opening the camera...");
    S.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: S.facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    setStatus(e.name === "NotAllowedError" ? "Camera permission was denied. Allow camera access in your browser settings and try again." :
      e.name === "NotFoundError" ? "No camera was found on this device." : "Could not open the camera. Another app may be using it.", true); return;
  }
  const v = $("video"); v.srcObject = S.stream; await v.play();
  S.live = true; S.dets = []; S.work = null;
  $("stage").hidden = false; $("controls").hidden = false; v.hidden = false;
  $("frame").classList.add("live"); $("frame").classList.toggle("mirror", S.facing === "user");
  $("canvas").width = v.videoWidth; $("canvas").height = v.videoHeight; $("perf").hidden = false;
  $("liveToggle").textContent = "Stop camera"; $("flip").disabled = false; setStatus("");
  liveLoop();
}
function stopLive() {
  S.live = false;
  if (S.stream) S.stream.getTracks().forEach(t => t.stop()); S.stream = null;
  const v = $("video"); v.srcObject = null; v.hidden = true; $("frame").classList.remove("live", "mirror");
  $("liveToggle").textContent = "Start camera"; $("flip").disabled = true;
  const c = $("canvas"); c.getContext("2d").clearRect(0, 0, c.width, c.height);
}
async function liveLoop() {
  const v = $("video"), c = $("canvas"), ctx = c.getContext("2d");
  while (S.live) {
    if (v.readyState >= 2 && v.videoWidth) {
      const t0 = performance.now();
      try {
        S.dets = await infer(v, v.videoWidth, v.videoHeight);
        if (!S.live) break;
        if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
        ctx.clearRect(0, 0, c.width, c.height); drawBoxes(ctx, c.width, c.height, false); renderList();
        const ms = Math.round(performance.now() - t0); $("perf").textContent = ms + " ms per frame (about " + (1000 / ms).toFixed(1) + " per second).";
      } catch (e) { setStatus(e.message, true); stopLive(); return; }
    }
    await new Promise(r => setTimeout(r, 30));
  }
}
$("liveToggle").addEventListener("click", () => S.live ? stopLive() : startLive());
$("flip").addEventListener("click", async () => { S.facing = S.facing === "user" ? "environment" : "user"; stopLive(); await startLive(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && S.live) stopLive(); });

/* ---------- tabs ---------- */
function setMode(mode) {
  if (S.mode === "live" && mode !== "live") stopLive();
  S.mode = mode; S.dets = []; S.work = null; setStatus("");
  $("tabPhoto").setAttribute("aria-selected", mode === "photo"); $("tabLive").setAttribute("aria-selected", mode === "live");
  $("photoPane").hidden = mode !== "photo"; $("livePane").hidden = mode !== "live";
  $("stage").hidden = true; $("controls").hidden = true; $("perf").hidden = true;
  const c = $("canvas"); c.getContext("2d").clearRect(0, 0, c.width, c.height);
}
$("tabPhoto").addEventListener("click", () => setMode("photo"));
$("tabLive").addEventListener("click", () => setMode("live"));

/* ---------- install and offline ---------- */
let deferred;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; $("installBtn").hidden = false; });
$("installBtn").addEventListener("click", async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("installBtn").hidden = true; });
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
