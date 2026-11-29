import io
import sys
from pathlib import Path

import pytest
import requests
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from api import index as api  # noqa: E402


def jpeg(size=(80, 60)):
    buf = io.BytesIO(); Image.new("RGB", size, "gray").save(buf, "JPEG"); return buf.getvalue()


class Resp:
    def __init__(self, status=200, body=None, headers=None):
        self.status_code, self._body, self.headers = status, body, headers or {}
    def json(self):
        if self._body is None: raise ValueError("no json")
        return self._body


GOOD = {"images": [{"shape": [60, 80], "results": [{"class": 0, "name": "face", "confidence": 0.9, "box": {"x1": 1, "y1": 2, "x2": 30, "y2": 40}}], "speed": {}}],
        "metadata": {"task": "detect"}}


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("ULTRALYTICS_ENDPOINT_URL", "https://example.run.app/")
    monkeypatch.setenv("ULTRALYTICS_API_KEY", "k-123")
    return api.app.test_client()


def post(client, data=None, conf="0.25", name="a.jpg"):
    return client.post("/api/detect", data={"file": (io.BytesIO(data if data is not None else jpeg()), name), "conf": conf},
                       content_type="multipart/form-data")


def test_success_sends_key_server_side_and_never_returns_it(client, monkeypatch):
    seen = {}
    def fake(url, **kw):
        seen.update(url=url, **kw); return Resp(200, GOOD)
    monkeypatch.setattr(api.requests, "post", fake)
    r = post(client)
    assert r.status_code == 200 and r.json["detections"][0]["name"] == "face" and r.json["width"] == 80
    assert seen["url"] == "https://example.run.app/predict" and seen["headers"]["Authorization"] == "Bearer k-123"
    assert "k-123" not in r.get_data(as_text=True)


def test_not_configured(monkeypatch):
    monkeypatch.delenv("ULTRALYTICS_ENDPOINT_URL", raising=False); monkeypatch.delenv("ULTRALYTICS_API_KEY", raising=False)
    assert post(api.app.test_client()).status_code == 503


def test_rejects_non_images_even_with_jpg_name(client):
    assert post(client, data=b"not an image at all", name="evil.jpg").status_code == 415


def test_rejects_empty_and_missing_file(client):
    assert post(client, data=b"").status_code == 400
    assert client.post("/api/detect", data={}, content_type="multipart/form-data").status_code == 400


def test_rejects_oversized(client):
    assert post(client, data=jpeg() + b"0" * (api.MAX_BYTES + 10)).status_code == 413


def test_bad_conf(client):
    assert post(client, conf="abc").status_code == 400


@pytest.mark.parametrize("up,expected", [(401, 502), (403, 502), (429, 429), (500, 502), (413, 413)])
def test_upstream_errors_mapped(client, monkeypatch, up, expected):
    monkeypatch.setattr(api.requests, "post", lambda *a, **k: Resp(up, {}, {"Retry-After": "7"}))
    r = post(client)
    assert r.status_code == expected
    if up == 429: assert r.headers["Retry-After"] == "7"


def test_timeout_and_network_errors(client, monkeypatch):
    def boom(exc):
        def f(*a, **k): raise exc
        return f
    monkeypatch.setattr(api.requests, "post", boom(requests.Timeout()))
    assert post(client).status_code == 504
    monkeypatch.setattr(api.requests, "post", boom(requests.ConnectionError()))
    assert post(client).status_code == 502


def test_malformed_upstream_body(client, monkeypatch):
    monkeypatch.setattr(api.requests, "post", lambda *a, **k: Resp(200, {"unexpected": True}))
    assert post(client).status_code == 502


def test_health(client):
    assert client.get("/api/health").json == {"status": "ok", "configured": True}
