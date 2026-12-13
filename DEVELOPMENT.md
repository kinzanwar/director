# Director development roadmap

## 0. Application foundation

- [x] Scaffold React, TypeScript, and Vite alongside FastAPI and Pydantic.
- [x] Establish the editorial shell, reusable design tokens, and navigation for all four stages.
- [x] Add local reference selection and preview.
- [x] Add a typed health endpoint and frontend status with retry.
- [x] Define server-side gateway settings with a configurable Sonnet default.

## 1. Analyze

- [x] Stream a raw image body with a bounded byte count, validate still JPEG, PNG, or WebP from decoded data, apply EXIF orientation, and resize the inference copy.
- [x] Use Pillow and NumPy for deterministic image dimensions, dominant colors, and luminance distribution. Measure luminance in linearized sRGB on a downsampled image. Contrast is the 95th minus the 5th luminance percentile. Transparent pixels use an ivory matte.
- [x] Send the prepared reference and measured characteristics to the visual analyst through an asynchronous OpenAI-compatible LiteLLM client. Validate returned JSON locally with Pydantic, keeping observations and confidence-rated setup inferences distinct from computed measures.
- [x] Render palette, observations, and inferred setup alongside the reference. Keep the selection and results mounted across stages, and support replacement and retries.
- [x] Cover image validation and measurements, strict response parsing, and gateway errors with automated tests. Exercise the real API with a synthetic image.
- [x] Build the dark reference viewer with fit, zoom, expanded preview, and a rule-of-thirds overlay aligned to the photograph. The inspector separates rendered-image measurements from AI observations and setup estimates.
- [x] Allow supported images whose browser MIME label and decoded format differ. Pillow identified the reported `IMG_1115.jpg` as MPO. Its primary JPEG is decoded, oriented, and re-encoded through the existing path. Auxiliary frames are ignored.
- [x] Verify the native chooser, same-file reselection, replacement, removal, and drag-and-drop in Chromium. Check file signatures locally for immediate feedback, normalize the preview MIME type from the signature, and send the untouched source bytes through the existing backend decoder. Keep the native input associated with each visible upload control.
- [x] Give the welcome spread and analysis workspace independent, full-width layouts. Cover 1440, 1600, 1920, and 390 px widths in the browser suite. The optional live test exercises loading, network retry, viewer controls, and stage retention through the browser.
- The welcome editorial, *Last light*, is an original AI-generated asset created for Director. The web-optimized image is bundled at `frontend/src/assets/last-light.webp` and labeled as inspiration in the interface.
- Evaluate analysis quality on a varied set of real photographs before using estimates for setup generation.

## 2. Reconstruct

- [x] Collect camera choice, optional model and lenses, lighting and modifiers, supports, backgrounds, and props. Allow custom labels, editable quantities, and removal.
- [x] Capture approximate locations and space, optional dimensions in meters or feet, available light and control, subject size, and practical restrictions. Preserve unspecified values as null and clear window placement when the user removes window availability.
- [x] Capture creative priority, existing-equipment and improvisation preferences, and optional notes. Share the photo and analysis across stages and keep the inventory in tab memory.
- [x] Validate the typed inventory through a dedicated Pydantic schema and a stateless API endpoint. Keep the result ready to pair with analysis as input to the future Studio Director agent.
- [x] Generate a personalized setup with the Studio Director, independently of the Visual Analyst. Reuse the completed visual findings and measured palette, luminance summary, and dimensions. The agent uses the shared asynchronous gateway, validates each result locally, and makes at most one correction attempt for invalid model output.
- [x] Return a scene with stable IDs, source and inventory links, one camera and subject, lighting roles, layout bounds, orientation, proposed elevation, and placement and reference notes. Keep the scene document separate from the descriptive brief so future canvas edits can update it without inference.
- [x] Enforce confirmed camera controls, inventory category and copy counts, stationary environmental objects, known bounds and ceiling, and window wall constraints. Optional unconfirmed household alternatives are kept outside the scene and require permission. Existing-equipment-only takes precedence.
- [x] Enable generation after analysis, show the plan alongside the reference, and invalidate results on reference, analysis, or inventory changes. Verify stale request handling and two contrasting live inventories in Chromium.
- [x] Render the validated scene in a responsive SVG studio with equipment illustrations, a persistent reference, a contextual inspector, adjustable overlays, and an expanded view. Use browser fixtures to cover phone plus window, multiple lights, a pet subject, and a limited kit.
- [x] Layer material-aware equipment illustrations and architectural shading. Render supported, contained, mounted, and associated objects in relation order while keeping each object independently selectable.
- Add direct equipment position and rotation editing over the shared scene model. Validate edited layouts before advancing to Capture.

### Scene conventions

The near-left corner of the working area is the origin. X increases to the right and Y increases away from the nominal camera side. Heading increases clockwise from +Y. Zero faces the far edge, 90 faces right, 180 faces the near edge, and 270 faces left. When both width and length are known, the scene uses the chosen room unit and those horizontal bounds. Relative scenes use both axes from 0 to 1 and omit numeric elevations. Room measurements supplied by the user are inputs. Scene positions and elevations are proposals, and window positions are schematic anchors on the existing wall.

The frontend flips world Y into SVG's downward Y axis and applies a uniform fit scale before viewport zoom and pan. Glyphs are drawn facing up at zero degrees. Window glazing aligns to the closest boundary and its light guide faces inward, with heading used to resolve corner ties. Drafting grid, marker placement, label collision checks, and viewport transforms are kept separate from scene data. Display overlays and interaction state are local to the current setup. Lighting and framing guides indicate direction and rough coverage, with no simulation of lens field of view, exposure, diffusion, or occlusion.

Each object may include a concise display label, an appearance hint, an optional footprint, and one relationship with a stable parent object ID. Coordinates stay absolute in the working area. Relationships describe an object resting on a surface, sitting inside a container, mounting on a support, shaping a light, or covering a window. The validator checks parent references, allowed categories, cycles, and overlap for supported or contained positions. Attached objects share the parent center when no relevant footprint is given. Relations and footprints are optional so older scenes still render. Use measured object sizes only when supplied. Otherwise the board uses illustrative symbol sizes for legibility, and those sizes do not become scene measurements.

The validator can enforce numeric bounds and resource rules. Placement and movement restrictions entered as prose require an on-site check. Light quality, access, visual similarity, and compatibility of custom gear are also subject to real-world verification.

## 3. Capture

- Generate practical shooting instructions from the current setup, including placement order, starting camera settings, and what to look for in a test frame.
- Keep the instructions synchronized with canvas edits and explain settings that depend on the camera or available light.

## 4. Refine

- Add attempt uploads and a side-by-side reference comparison.
- Implement a critic agent that ranks visible differences and recommends specific adjustments the user can make with their setup.
- Track attempts alongside their associated setup so users can see what they changed.

## 5. Final project validation

- Exercise the end-to-end workflow with real reference and attempt photographs across several equipment and space constraints.
- Verify keyboard navigation, mobile layouts, gateway failure states, and upload limits.
- Define retention before adding persistent image storage. Keep credentials and image payloads out of application logs.
- Prepare an evaluated demo that identifies expected model uncertainty and labels any offline fixtures.

## Architecture

Keep HTTP endpoints responsible for parsing and validating requests. Run Pillow and NumPy work off the event loop, and reuse an asynchronous gateway HTTP client for the lifetime of the FastAPI process. Keep model output validation in the agent so each workflow stage can use its own contract. Give the visual analyst, studio director, and critic their own input and output schemas, and keep deterministic image measurements callable without the gateway. Use stable setup coordinates and units as the contract between the backend and the SVG canvas.
