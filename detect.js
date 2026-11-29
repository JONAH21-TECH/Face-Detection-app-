/* Pre- and post-processing for a YOLO detection model exported to ONNX (input 1x3x640x640, output 1x(4+classes)x8400).
   Pure functions with no browser dependencies, so they can be unit-tested in Node. */
(function (root) {
  const SIZE = 640;

  /* Ultralytics-style letterbox: scale to fit, centre, pad with grey (114). */
  function letterboxParams(width, height, size = SIZE) {
    const r = Math.min(size / width, size / height);
    const nw = Math.round(width * r), nh = Math.round(height * r);
    const dw = (size - nw) / 2, dh = (size - nh) / 2;
    return { r, nw, nh, left: Math.round(dw - 0.1) + 0, top: Math.round(dh - 0.1) + 0, size };
  }

  /* RGBA pixels (size x size) -> Float32 CHW, RGB, values 0..1. */
  function toCHW(rgba, size = SIZE) {
    const n = size * size, out = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
      out[i] = rgba[i * 4] / 255;
      out[n + i] = rgba[i * 4 + 1] / 255;
      out[2 * n + i] = rgba[i * 4 + 2] / 255;
    }
    return out;
  }

  function iou(a, b) {
    const x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1), x2 = Math.min(a.x2, b.x2), y2 = Math.min(a.y2, b.y2);
    const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    const union = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter;
    return union <= 0 ? 0 : inter / union;
  }

  /* Greedy non-maximum suppression, per class. */
  function nms(boxes, iouThr) {
    const sorted = boxes.slice().sort((a, b) => b.confidence - a.confidence), keep = [];
    for (const b of sorted) if (keep.every(k => k.class !== b.class || iou(k, b) < iouThr)) keep.push(b);
    return keep;
  }

  /* data: Float32Array laid out [channel][anchor]; dims: [1, 4+nc, anchors]. Returns boxes in original-image pixels. */
  function decode(data, dims, opts) {
    const { conf = 0.25, iou: iouThr = 0.5, params, width, height, maxDet = 100 } = opts;
    const channels = dims[1], n = dims[2], nc = channels - 4, cand = [];
    for (let i = 0; i < n; i++) {
      let best = -1, cls = 0;
      for (let k = 0; k < nc; k++) { const s = data[(4 + k) * n + i]; if (s > best) { best = s; cls = k; } }
      if (best < conf) continue;
      const cx = data[i], cy = data[n + i], w = data[2 * n + i], h = data[3 * n + i];
      const x1 = (cx - w / 2 - params.left) / params.r, y1 = (cy - h / 2 - params.top) / params.r;
      const x2 = (cx + w / 2 - params.left) / params.r, y2 = (cy + h / 2 - params.top) / params.r;
      cand.push({
        x1: Math.min(width, Math.max(0, x1)), y1: Math.min(height, Math.max(0, y1)),
        x2: Math.min(width, Math.max(0, x2)), y2: Math.min(height, Math.max(0, y2)), confidence: best, class: cls,
      });
    }
    return nms(cand.filter(b => b.x2 > b.x1 && b.y2 > b.y1), iouThr).slice(0, maxDet);
  }

  const api = { SIZE, letterboxParams, toCHW, iou, nms, decode };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Detect = api;
})(typeof self !== "undefined" ? self : this);
