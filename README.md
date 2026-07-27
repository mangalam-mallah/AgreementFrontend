# Agreement register — frontend

A React (Vite) app with a single screen: drop a PDF, watch it get read, download the Excel.

It talks to the Flask backend you already have (`house_agreement_extractor/app.py`) running on `http://127.0.0.1:5000`.

---

## Setup

```bash
npm install
```

## Run

```bash
npm run dev
```

Open the URL it prints — usually `http://localhost:5173`.

> **Make sure the Flask backend is already running on port 5000** before you upload a file (`python app.py` in the backend folder). The backend now needs one extra package for this to work — see note below.

---

## One backend change required: CORS

Browsers block a page on `localhost:5173` from calling an API on `localhost:5000` unless the API explicitly allows it. The updated `app.py` (provided separately) already includes this fix via `flask-cors`. If you're running an older copy of the backend, add:

```bash
pip install flask-cors
```

and in `app.py`:

```python
from flask_cors import CORS
app = Flask(__name__)
CORS(app)
```

---

## Changing the backend address

If your Flask server runs somewhere other than `http://127.0.0.1:5000`, open `src/AgreementExtractor.jsx` and edit the top line:

```js
const API_BASE = "http://127.0.0.1:5000";
```

---

## What it does

1. **Upload** — drag a PDF in, or click "Browse for file." Only `.pdf` is accepted; anything else is rejected with a message before it's sent.
2. **Process** — once you click "Begin extraction," the app uploads the file, gets a `job_id` back immediately, and polls `/status/<job_id>` every 3 seconds. While waiting, an animated scan loader shows a moving progress bar and rotates through messages like "Reading pages 6 to 8" so the wait doesn't feel stuck — this is a visual approximation; actual server progress is just "processing" until done.
3. **Result** — once the backend reports `status: done`, the screen swaps to a register table showing all 9 extracted fields, plus a "Download Excel" button that hits `/download/<job_id>`.
4. **Reset** — "Process another agreement" clears everything and returns to the upload screen.

---

## Project structure

```
frontend/
├── index.html
├── package.json
├── vite.config.js
└── src/
    ├── main.jsx              ← React entry point
    ├── App.jsx                ← Wraps the main component
    ├── AgreementExtractor.jsx ← All UI + logic lives here
    └── index.css              ← Color tokens, fonts, base styles
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Could not reach the server" | Backend isn't running, or is on a different port — check `API_BASE` |
| Browser console shows a CORS error | Install `flask-cors` and add `CORS(app)` to the backend (see above) |
| Upload succeeds but status never finishes | Normal for long PDFs — OCR takes 1–3 minutes. Check the backend's terminal for progress logs |
| Page is blank | Run `npm install` again, then `npm run dev` — check terminal for errors |
