"use strict";
const $ = id => document.getElementById(id);
const MAX_SIDE = 1024, REQUEST_CONF = 0.10;
const COLORS = ["#22C3A6", "#F2B01E", "#E4572E", "#3A8FB7", "#B36AE2", "#7BC043"];
let state = { bitmap: null, result: null, busy: false };

["camera", "gallery"].forEach(id => $(id).addEventListener("change", e => {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (f) analyse(f);
}));
$("conf").addEventListener("input", () => { $("confVal").textContent = $("conf").value + "%"; render(); });

function setStatus(text, isError) {
  const el = $("status");
  el.hidden = !text; el.textContent = text || "";
  el.classList.toggle("error", !!isError);
}

async function toBitmap(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { return await createImageBitmap(file); }
}

// Shrink the photo before upload: phones take huge pictures, and the server accepts about 4 MB.
async function prepare(file) {
  const bmp = await toBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise(res => c.toBlob(res, "image/jpeg", 0.85));
  return { bitmap: c, blob };
}

async function analyse(file) {
  if (state.busy) return;
  if (!file.type.startsWith("image/")) { setStatus("Please choose an image file.", true); return; }
  state.busy = true; state.result = null;
  $("controls").hidden = true;
  try {
    setStatus("Preparing photo...");
    let prepared;
    try { prepared = await prepare(file); } catch { throw new Error("That file could not be read as an image. Try another photo."); }
    const { bitmap, blob } = prepared;
    state.bitmap = bitmap;
    $("stage").hidden = false; draw();
    setStatus("Analysing. The first photo can take up to 30 seconds while the model wakes up.");
    const fd = new FormData(); fd.append("file", blob, "photo.jpg"); fd.append("conf", String(REQUEST_CONF));
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 40000);
    let res;
    try { res = await fetch("/api/detect", { method: "POST", body: fd, signal: ctl.signal }); }
    finally { clearTimeout(timer); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong (" + res.status + ").");
    state.result = data; setStatus("");
    $("controls").hidden = false; render();
  } catch (e) {
    const msg = e.name === "AbortError" ? "This is taking too long. Check your connection and try again." :
      (e instanceof TypeError ? "Could not reach the server. Check your connection and try again." : e.message);
    setStatus(msg, true);
  } finally { state.busy = false; }
}

function shown() {
  const min = Number($("conf").value) / 100;
  return (state.result ? state.result.detections : []).filter(d => d.confidence >= min);
}

function draw() {
  const c = $("canvas"), b = state.bitmap; if (!b) return;
  c.width = b.width; c.height = b.height;
  const ctx = c.getContext("2d"); ctx.drawImage(b, 0, 0);
  const lw = Math.max(2, Math.round(c.width / 220)), fs = Math.max(14, Math.round(c.width / 22));
  ctx.lineWidth = lw; ctx.font = "700 " + fs + "px Calibri, Arial, sans-serif"; ctx.textBaseline = "top";
  shown().forEach(d => {
    const col = COLORS[(d.class ?? 0) % COLORS.length], x = d.box.x1, y = d.box.y1, w = d.box.x2 - d.box.x1, h = d.box.y2 - d.box.y1;
    ctx.strokeStyle = col; ctx.strokeRect(x, y, w, h);
    const label = d.name + " " + Math.round(d.confidence * 100) + "%", tw = ctx.measureText(label).width + 8, th = fs + 6;
    const ly = y - th >= 0 ? y - th : y;
    ctx.fillStyle = col; ctx.fillRect(x, ly, tw, th);
    ctx.fillStyle = "#0E1428"; ctx.fillText(label, x + 4, ly + 3);
  });
}

function render() {
  draw();
  const items = shown(), list = $("list"); list.textContent = "";
  $("summary").textContent = items.length === 0 ? "Nothing detected at this confidence" :
    items.length + (items.length === 1 ? " detection" : " detections");
  items.sort((a, b) => b.confidence - a.confidence).forEach(d => {
    const li = document.createElement("li"), name = document.createElement("span"), sw = document.createElement("span");
    sw.className = "sw"; sw.style.background = COLORS[(d.class ?? 0) % COLORS.length];
    name.append(sw, d.name); const pct = document.createElement("b"); pct.textContent = Math.round(d.confidence * 100) + "%";
    li.append(name, pct); list.append(li);
  });
}

let deferred;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; $("installBtn").hidden = false; });
$("installBtn").addEventListener("click", async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("installBtn").hidden = true; });
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
