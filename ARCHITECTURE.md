# Director technical guide

[README](README.md) · [Development notes](DEVELOPMENT.md)

## Application boundary

React owns browser state in [App.tsx](frontend/src/App.tsx), with API clients and deterministic helpers in [frontend/src/lib](frontend/src/lib). Uploads are previewed as browser object URLs. Capture derives its checklist using [shootingSequence](frontend/src/lib/capture.ts), and Refine keeps critique results with the attempt that generated them.

[main.py](backend/director/main.py) registers the FastAPI routes and creates one asynchronous HTTP client per application lifespan. The same [GatewayClient.complete()](backend/director/gateway.py) serves all three AI tasks through LiteLLM’s OpenAI-compatible chat completions endpoint. Configuration and credentials are loaded by [Settings](backend/director/config.py) on the server. Image preparation and measurement run in worker threads.

| Route | Request and responsibility |
| --- | --- |
| `GET /api/health` | Returns local API health independently of gateway configuration. |
| `POST /api/reference/analysis` | Accepts raw image bytes, prepares the reference, and returns visual findings with deterministic measurements. |
| `POST /api/reconstruct/inventory/validate` | Validates an inventory against the typed constraints. |
| `POST /api/reconstruct/setup` | Accepts completed analysis and inventory, resolves a proposed plan, and returns a validated scene. |
| `POST /api/refine/comparison` | Accepts both images as base64 in JSON and optional inventory and setup context. Returns a critique with deterministic differences. |

## Generative AI concepts in the implementation

| Concept | Implementation |
| --- | --- |
| **Multimodal grounding** | [VisualAnalyst.analyze()](backend/director/analysis/agent.py) supplies a prepared reference image and measured values. [PhotographicCritic.compare()](backend/director/refine/critic.py) identifies the reference and attempt explicitly and sends both images, measured tonal and aspect ratio differences, and optional setup context. |
| **Role-specific system prompts and orchestration** | Each of the three agents has its own `SYSTEM_PROMPT` and response contract. [StudioDirector.generate()](backend/director/reconstruct/agent.py) consumes structured reference analysis and inventory from the earlier stages. This lets the planner reuse observations without requesting another visual analysis. |
| **Structured output and grounding in evidence** | The prompts include JSON schemas generated from Pydantic models. Analyze separates visible observations from confidence-rated inferences with image cues. Reconstruct requests `SetupIntent` with proposed placements and reference decisions. Refine validates findings, their supporting evidence, and up to three prioritized actions with expected visual effects. |
| **Deterministic resolution and validation** | [resource_catalog() and resolve_intent()](backend/director/reconstruct/intent.py) derive resource keys and resolve proposed placements to scene IDs and inventory resources. [confirmed_matches() and align_matched_resources()](backend/director/reconstruct/fidelity.py) use unambiguous names and compatible roles to match known resources and retain significant relations where possible. [validate_proposal()](backend/director/reconstruct/setup.py) checks scene, resource, and placement constraints. |

### Scene construction and recovery

The resource catalog limits the plan to declared equipment and eligible environmental features. The resolver can derive a shared position for supported or contained objects when there is a usable parent anchor. Validation checks inventory IDs and quantities, confirmed camera controls, fixed environmental features, bounds, and spatial relationships. Ambiguous or missing reference details can require confirmation before shooting. Unconfirmed household alternatives appear as optional notes when permitted and stay outside the executable scene.

Analyze uses [parse_analysis()](backend/director/analysis/agent.py) to validate the first response and exposes a manual retry when parsing fails. Setup validates the typed intent and resolved scene, then allows one correction for recoverable response or validation failures within an 85-second budget. A truncated setup can receive a larger token budget on that retry. Refine allows one correction for malformed or incomplete model output within 80 seconds. Filtered results, timeouts, and gateway availability errors become user-facing errors. A failed generation preserves the user’s input for retry.

## Images, measurements, and the Studio

[prepare_reference()](backend/director/analysis/images.py) checks the decoded format and dimensions, uses the primary JPEG for JPEG-family MPO input, applies EXIF orientation, and composites transparency on ivory. It measures the oriented image and creates a metadata-cleared JPEG for inference with a maximum edge of 1,600 pixels.

[measure_image()](backend/director/analysis/images.py) extracts up to five palette swatches by frequency and uses linearized sRGB to compute mean luminance, a 32-bin histogram, and the shares below 0.18, from 0.18 up to 0.65, and at or above 0.65. Tonal contrast is the difference between the 95th and 5th luminance percentiles. Color and luminance statistics use a sample with a maximum edge of 256 pixels. Reported width and height come from the oriented source.

[compare_measurements()](backend/director/refine/critic.py) calculates attempt-minus-reference differences for mean luminance, contrast, shadow, midtone and highlight shares, and the width-to-height ratio. The response also carries both measured palettes. [AttemptProgress](frontend/src/components/refine/AttemptProgress.tsx) compares the absolute distance to the reference for the current and earlier attempts, measure by measure. Photographic quality still requires visual judgment.

The validated scene is rendered locally in [StudioCanvas](frontend/src/components/studio/StudioCanvas.tsx) and [AngledScene](frontend/src/components/studio/AngledScene.tsx). They share positions, orientation, and relationships. The layout uses room units when width and length are known and relative coordinates otherwise. The SVG diagrams show proposed placement and approximate light and camera directions. Exposure, diffusion, occlusion, and lens field of view require a real-world check. See [Scene conventions](DEVELOPMENT.md#scene-conventions) for the axes and orientation.
