# Director

Director is a photography recreation studio. Its four stages take you from a reference photograph through analysis, a setup tailored to your equipment, shooting instructions, and feedback on a new attempt.

Analyze is available. Choose or drop a photograph to open the reference viewer. You can fit, zoom, expand, or overlay a rule-of-thirds grid. Select **Analyze photograph** for measured palette and luminance, AI observations, and confidence-rated setup estimates. Reconstruct turns a completed reference analysis and your resources into a personalized photography setup. Capture and Refine are planned.

## Run locally

Use Node.js 22.12+ (or 24 LTS) with npm and Python 3.12. Run these commands from the repository root.

In the first terminal, install and start FastAPI.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python -m uvicorn director.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

In another terminal, install and start Vite.

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open [Director](http://localhost:5173). The status in the header should read **API connected**. Vite forwards requests under `/api` to FastAPI. To check the API directly, request [GET /api/health](http://127.0.0.1:8000/api/health). It returns `{"status":"ok"}` when FastAPI is up. The [OpenAPI documentation](http://127.0.0.1:8000/docs) is also available.

## Configuration

For a fresh checkout, run `cp .env.example .env` from the repository root and fill in the gateway base URL and key locally. Basic navigation and inventory editing can run without gateway credentials. Analyze and setup generation require gateway access.


Server settings in `backend/director/config.py` read `LITELLM_BASE_URL`, `LITELLM_API_KEY`, and the optional `LITELLM_MODEL` from the repository-root `.env` or the backend process environment. The model defaults to `external/sonnet-5-5`. The existing `.env` is ignored by Git. Keep gateway settings on the server and reserve `VITE_` variables for public values.

The health endpoint checks FastAPI independently of gateway credentials. The base URL should be the OpenAI-compatible API root configured by the course. Director appends `/chat/completions`.

## Reference analysis

- The native file picker and drag-and-drop share a local format check. A supported selection opens the viewer immediately, and analysis starts only when you select **Analyze photograph**.
- The API accepts still JPEG, PNG, and WebP images up to 12 MiB, 24 megapixels, and 8,192 pixels on either side. Director validates the decoded format independently of the filename and browser MIME label, uses the primary JPEG from JPEG-family MPO files, and applies EXIF orientation. Export unsupported formats as JPEG, PNG, or WebP.
- **Analyze photograph** uploads the file to FastAPI. The server measures it in memory and sends a resized JPEG with a maximum edge of 1,600 pixels and no original EXIF metadata to the configured gateway. Images and results are kept in the browser tab while navigating within Director, and are cleared on refresh. Director does not store a server-side copy.
- The measured palette and 32-bin luminance histogram summarize the rendered image. Light direction, softness, and camera perspective are estimates from visible cues. The results can change with model output.
- To call the API directly, send raw image bytes to `POST /api/reference/analysis` as `application/octet-stream` or with a supported image `Content-Type`.

```sh
curl --fail-with-body -H 'Content-Type: image/png' --data-binary @reference.png \
  http://127.0.0.1:8000/api/reference/analysis
```

## Reconstruct inventory

Open **Continue to Reconstruct** from a completed analysis, or open **Reconstruct** directly to start without a reference. Use **Equipment**, **Space & subject**, and **Creative brief** to record available gear, quantities, environmental constraints, and preferences. Camera model, lenses, measured dimensions, and notes are optional. Blank or unknown values remain unspecified. Switching between meters and feet converts measurements already entered.

The reference, analysis, inventory, and generated setup persist across workflow navigation in the open tab and clear on refresh. Select **Generate setup** in **Creative brief** after Analyze is complete. The request to `POST /api/reconstruct/setup` validates the inventory and completed analysis before sending them to the Studio Director. It does not resend the photo or rerun the Visual Analyst. The optional camera-controls checklist is the source of supported settings.

The generated plan includes placement, reference cues, compromises, and on-site checks. **Edit inventory** returns to your inputs, and **Regenerate setup** requests a new plan. Changing the photo, analysis, or inventory invalidates the prior setup. The plan accounts for significant reference elements and calls out unavailable resources or confirmed substitutes. The studio opens as soon as a setup is generated. Its default angled view draws dimensional miniatures from the validated setup. Switch between **Studio** and **Overhead**, or use **Orbit left** and **Orbit right** to see around the arrangement. Both views preserve the selected object. Select an object on the plan or in the inspector to see its placement, proposed height when available, purpose, and reference cue. The reference stays alongside the plan on desktop and is available below the diagram on smaller screens.

Drag open space or use the arrow keys with the diagram focused to pan. Use the zoom buttons or +/−, **Fit scene** to recenter, and **Reset view** to restore the default view. **Expand** opens the larger diagram. Grid, labels, lighting coverage, and camera framing can each be switched off. The plan can show layered arrangements such as a subject in a basket on a table, with each object available in the inspector. Lighting guides and miniature dimensions without supplied measurements are illustrative. The studio uses no extra model calls and equipment positions cannot be edited yet.

## Tests

```sh
.venv/bin/python -m pip install -r backend/requirements-dev.txt
PYTHONPATH=backend .venv/bin/python -m pytest backend/tests
```

The automated tests use generated images and isolated gateway doubles. A live smoke test requires the course gateway credentials and can use the API command above with a small synthetic image you generate locally.

With both development servers running, run the Chromium suite. Studio tests use isolated setup fixtures for reproducible desktop and mobile scenarios.

```sh
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend run test:browser
```

Set `DIRECTOR_LIVE_TEST=1` to run the live gateway journey with the bundled editorial image and compare a phone-only kit with a measured mirrorless-and-LED setup. Set `DIRECTOR_CAPTURE_SCREENSHOTS=1` to save browser screenshots, and use `DIRECTOR_TEST_OUTPUT` to choose the output directory.

## Build

```sh
npm --prefix frontend run build
```

Vite emits the production frontend in `frontend/dist/`. Serve that directory and route `/api/*` to FastAPI on the same origin when deploying.

## Repository layout

- `frontend/src/components/` holds workflow navigation, connection status, the reference uploader, and the analysis results view.
- `frontend/src/lib/` holds the stage definitions and typed API clients.
- `frontend/src/styles.css` defines the color, typography, and spacing tokens alongside the application styles.
- `backend/director/api/` holds FastAPI routes and their Pydantic contracts.
- `backend/director/analysis/` contains image preparation, deterministic measurements, and the visual analyst and its result schemas.
- `backend/director/gateway.py` and `backend/director/config.py` own gateway transport and configuration.
