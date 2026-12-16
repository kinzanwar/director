# Director

Director helps photographers recreate a reference image with the equipment and space they actually have. A photograph suggests how a scene was lit and framed, but leaves out many of the decisions needed to set up a new shoot. Director turns those visual clues into a plan, guides the shoot, and helps the photographer compare attempts.

The workspace keeps the reference, inventory, setup, and attempts available as you move between stages. You can inspect a suggested placement in the Studio, follow it as a checklist on set, then compare photographs and measurements directly. In a chat interface, you would need to reconstruct that context from earlier messages and organize the plan and results yourself.

## Workflow

| Stage | What you can do |
| --- | --- |
| **Analyze** | Choose or drop a reference, inspect it with zoom and a rule-of-thirds guide, and request an analysis. The results separate measured color and luminance from visual observations and confidence-rated inferences about the setup. |
| **Reconstruct** | Record your equipment, available space, and creative brief, then select **Generate setup** in **Creative brief**. Inspect proposed positions and reference cues in an interactive angled or overhead Studio with orbit, pan, zoom, and lighting and framing guides. |
| **Capture** | Follow a shooting sequence based on the validated plan. Use the reference, placement cues, and available camera settings as you work through the steps and record your progress. |
| **Refine** | Compare a reference and multiple attempts side by side, with a slider, or as an overlay. Request a photographic critique for each attempt. Use **Between attempts** to review how the measured differences changed and revisit the earlier critique's advice. |

## Run locally

You need **Node.js 22.12 or later in the Node 22 line, or Node 24 LTS**, npm, and **Python 3.12**. The commands below use a macOS or Linux shell. On Windows, use `py -3.12` to create the virtual environment and `.venv\Scripts\python.exe` for commands that use its interpreter.

From the repository root on a fresh clone, install dependencies and create the local configuration.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
cp .env.example .env
```

Set the following values in the root `.env` file or in the backend process environment. Leave the example file free of credentials.

| Variable | Value |
| --- | --- |
| `LITELLM_BASE_URL` | The OpenAI-compatible API root provided for the course gateway. Director appends `/chat/completions`. |
| `LITELLM_API_KEY` | Your gateway key. Keep it on the server. |
| `LITELLM_MODEL` | Optional model override. The default is `external/sonnet-5-5`. Use a model with image input support for Analyze and Refine. |

Start FastAPI in one terminal and Vite in another. Run both commands from the repository root.

```sh
.venv/bin/python -m uvicorn director.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

```sh
npm --prefix frontend run dev
```

- Open the [Director workspace](http://127.0.0.1:5173). **Connected** means the local backend answered its health check.
- Open [API health](http://127.0.0.1:8000/api/health) to verify `{"status":"ok"}`, or [Swagger UI](http://127.0.0.1:8000/docs) to inspect the API.
- To verify the AI workflow with valid credentials, upload a supported photograph and select **Analyze photograph**. A successful result includes measurements and observations. Basic navigation, inventory entry, and the local photograph viewers work without credentials.

| If you see | Check |
| --- | --- |
| **Connection unavailable** | Start FastAPI on port 8000 and use **Retry**. Vite proxies `/api` to that address. If a startup command reports an occupied port, check whether Director is already serving it. The documented frontend and backend ports are 5173 and 8000. |
| A healthy backend but a failed AI request | Check the gateway API root, key, model access, and model capabilities. Restart the backend after changing process environment variables. Retry later if the gateway is busy. |
| A photograph that fails to open or analyze | Export a still JPEG, PNG, or WebP. Each upload is limited to 12 MiB, 24 megapixels, and 8,192 pixels on either side. |
| **Generate setup** is unavailable | Complete Analyze and open **Creative brief**. Save or cancel any draft equipment entries before advancing. |
| Playwright reports a missing browser | Run the Chromium installation command below. Keep both development servers running for browser tests. |

## Architecture and course concepts

React and TypeScript manage the workflow, tab state, visualizations, and local photograph comparisons. FastAPI validates requests, prepares and measures images with Pillow and NumPy, and calls the LiteLLM gateway asynchronously. Pydantic validates AI outputs before the frontend uses them.

The implementation demonstrates multimodal prompting, role-specific system prompts, task orchestration, structured output validation, and the use of deterministic computations to ground and validate model output. `VisualAnalyst.analyze()` examines one image, `StudioDirector.generate()` converts analysis and inventory into a scene, and `PhotographicCritic.compare()` evaluates two images. The Studio and shooting checklist run locally from the validated scene. See the [technical guide](ARCHITECTURE.md) for the source paths, scene resolution, recovery rules, and measurement formulas. [Development notes](DEVELOPMENT.md) preserve the implementation history and scene conventions.

## Privacy and limitations

Director keeps the reference, setup, shooting progress, and attempt history in the current browser tab. Reloading clears that state. The backend processes image uploads in memory. For Analyze and Refine, it sends resized JPEG copies with original image metadata removed to the configured gateway. Reconstruct sends structured analysis and inventory without resending the image. Refine also sends relevant setup and inventory context when a current setup exists. Gateway retention is governed by the configured provider.

Image statistics summarize the rendered frame. Lighting, framing, and photographic quality are model judgments. Studio positions and heights are proposed, and lighting guides are illustrative. A setup depends on the accuracy of the inventory and room inputs. Verify real-world clearance and equipment compatibility before shooting. The Studio displays the positions in the generated plan and provides controls for inspection and navigation.

## Tests and production build

Run these commands from the repository root. Install Chromium once and keep both development servers running for the frontend suite.

```sh
.venv/bin/python -m pip install -r backend/requirements-dev.txt
PYTHONPATH=backend .venv/bin/python -m pytest backend/tests
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend run test:browser
npm --prefix frontend run build
```

Backend tests use synthetic images and mocked gateway responses. Browser tests that need analysis, setup, or critique responses use local fixtures and mocked requests. One live gateway test is opt-in and skipped by default. `DIRECTOR_CHROME` can point Playwright to a compatible installed Chromium executable.

The production command type-checks the frontend and writes static files to `frontend/dist/`. Serve that directory and route `/api/*` to FastAPI on the same origin.
