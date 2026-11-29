"""Local runner: set the two environment variables, then  python app.py  and open http://127.0.0.1:5000
(On Vercel the files in public/ are served directly and api/index.py runs as the function.)"""
import os
from flask import send_from_directory
from api.index import app

PUBLIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")


@app.route("/", defaults={"path": "index.html"})
@app.route("/<path:path>")
def static_files(path):
    return send_from_directory(PUBLIC, path)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")), debug=False)
