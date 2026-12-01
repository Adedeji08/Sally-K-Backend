# AI Sketch API

Lets a seller draw (or import) a design sketch, save it to their own gallery, and optionally turn it into a photorealistic image via an AI image model running in the background. The frontend never talks to the AI provider directly — only to this API — so the provider can be swapped later (see "How the AI step works") without any frontend change.

- **Base URL:** `http://localhost:3900/api/v1/sketches`
- **Auth:** every route requires `Authorization: Bearer <token>` for a logged-in **SELLER**.
- **Response envelope:** `{ "status": true | false, "message": "...", "data": { ... } | [ ... ] | null }`

---

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/config` | Styles, figure guides, description length limit, daily render cap — nothing hardcoded in the frontend |
| GET | `/?filter=&search=` | List the seller's sketch gallery |
| POST | `/` | Save a new sketch |
| GET | `/:id` | One sketch + its full render history (also refreshes any in-progress render) |
| PATCH | `/:id` | Edit a sketch (re-save after redrawing, rename, change notes/client) |
| DELETE | `/:id` | Delete a sketch |
| POST | `/:id/renders` | "Bring it to life" — start an AI render |
| POST | `/:id/renders/:renderId/retry` | Retry a failed render |

That's 8 — the drawing canvas itself is entirely frontend; nothing about pen/eraser/undo/paper-style needs a backend endpoint. Saving the drawing as an image file goes through the **existing upload endpoint**, not a new one — see below.

---

## Saving the drawing itself

The canvas exports a PNG (or the seller imports a photo of a paper sketch — same thing from here). Upload it through the existing uploads module, reusing its Cloudinary storage and validation:

```
POST /api/v1/uploads/sketch
Authorization: Bearer <seller token>
Content-Type: multipart/form-data

file: <the PNG>
```
**201**
```json
{ "data": { "url": "https://res.cloudinary.com/.../sketches/abc123.png", "publicId": "sallyk/sketches/abc123" } }
```
Then pass that `url` as `imageUrl` to `POST /sketches` below. This is the same pattern product images already use — one upload call, then reference the URL — so there's no parallel upload path to maintain.

---

## GET `/config`

**200**
```json
{
  "status": true,
  "message": "Sketch config fetched successfully",
  "data": {
    "styles": [
      { "value": "ON_MODEL", "label": "On a model" },
      { "value": "FLAT_LAY", "label": "Flat lay" },
      { "value": "GHOST_MANNEQUIN", "label": "Ghost mannequin" }
    ],
    "figureGuides": [],
    "descriptionMaxLength": 300,
    "dailyRenderLimit": 10
  }
}
```
`figureGuides` is an array of `{ gender, imageUrl }` — **empty today**, by design (see "Figure guide images" below). When it's empty, hide the guide picker entirely rather than rendering an empty dropdown.

---

## GET `/?filter=&search=`

| Param | Values |
|---|---|
| `filter` | `all` (default) \| `brought_to_life` (has at least one `COMPLETED` render, ever) \| `sketch_only` (no completed render) |
| `search` | matches sketch name, case-insensitive |

**200**
```json
{
  "status": true,
  "message": "Sketches fetched successfully",
  "data": [
    {
      "id": "92cbc2f0-...", "sellerId": "...", "clientId": null,
      "name": "Mermaid gown with cape", "notes": "Satin, deep red",
      "imageUrl": "https://res.cloudinary.com/.../test-sketch.png",
      "createdAt": "...", "updatedAt": "...",
      "client": null,
      "latestRender": {
        "id": "...", "style": "ON_MODEL", "description": "Red carpet lighting",
        "status": "FAILED", "resultImageUrl": null,
        "errorMessage": "AI image generation isn't configured yet — set REPLICATE_API_TOKEN and REPLICATE_SKETCH_MODEL_VERSION",
        "createdAt": "...", "updatedAt": "..."
      }
    }
  ]
}
```
`latestRender` is only the most recent attempt (or `null` if never rendered) — enough for a gallery card's thumbnail/badge. Use its `status` to show the "Rendering" badge (`PROCESSING`) on the card. Sorted by `updatedAt desc`.

---

## POST `/` — save a sketch

```json
{
  "name": "Mermaid gown with cape",
  "imageUrl": "https://res.cloudinary.com/.../abc123.png",
  "clientId": "81682fe9-e6f1-46e3-9667-50a7a6dab0e5",
  "notes": "Satin, deep red"
}
```
| Field | Rules |
|---|---|
| `name` | required, 1–150 chars |
| `imageUrl` | required, a valid URL (from the upload step above) |
| `clientId` | optional — must be one of the seller's own Measurement Book clients |
| `notes` | optional, max 1000 chars |

**201** — the created sketch (same shape as a list row, minus `latestRender`).

---

## GET `/:id`

Full sketch detail plus **every** render ever attempted (newest first) — the comparison-slider history and the full style/description/status per attempt.

**200**
```json
{
  "status": true,
  "message": "Sketch fetched successfully",
  "data": {
    "id": "92cbc2f0-...", "sellerId": "...", "clientId": null,
    "name": "Mermaid gown with cape", "notes": "Switched to emerald green",
    "imageUrl": "https://res.cloudinary.com/.../test-sketch.png",
    "createdAt": "...", "updatedAt": "...",
    "client": null,
    "renders": [
      {
        "id": "69feb07b-...", "style": "ON_MODEL", "description": "Red carpet lighting",
        "status": "FAILED", "resultImageUrl": null,
        "errorMessage": "...", "createdAt": "...", "updatedAt": "..."
      }
    ]
  }
}
```
**This is also the poll target.** Every call to `GET /:id` lazily re-checks the AI provider for any render still `PROCESSING` and updates it before responding — so the frontend's "check every 4 seconds while rendering" behavior works by polling this one endpoint; there's no separate "check render status" call and no background worker process to run. **404** `{ "message": "Sketch not found" }` if it doesn't exist or belongs to another seller.

---

## PATCH `/:id`

All fields from create, optional — used both for a rename/notes edit and for "saved sketches can be opened and drawn on again" (re-upload the redrawn PNG via `/uploads/sketch`, then `PATCH` with the new `imageUrl`).
```json
{ "notes": "Switched to emerald green" }
```
`clientId` can be set to `null` explicitly to unlink a client.

## DELETE `/:id`
**200** `{ "message": "Sketch deleted successfully", "data": null }`. Deletes its render history too.

---

## POST `/:id/renders` — "Bring it to life"

```json
{ "style": "ON_MODEL", "description": "Red carpet lighting, dramatic shadows" }
```
| Field | Rules |
|---|---|
| `style` | required, one of `config.styles[].value` |
| `description` | optional, max `config.descriptionMaxLength` chars |

Returns **immediately** (`201`) with the render in `PROCESSING` — the actual AI call happens asynchronously; the frontend finds out it's done by polling `GET /sketches/:id` (above).

**201 — started**
```json
{ "data": { "id": "...", "style": "ON_MODEL", "description": "...", "status": "PROCESSING", "resultImageUrl": null, "errorMessage": null, "createdAt": "...", "updatedAt": "..." } }
```

**201 — failed to even start** (e.g. the AI provider isn't configured, or rejected the request) — still `201`, not an error response, because the render itself was recorded; the failure is *in* the render:
```json
{ "data": { "...": "...", "status": "FAILED", "errorMessage": "AI image generation isn't configured yet — set REPLICATE_API_TOKEN and REPLICATE_SKETCH_MODEL_VERSION" } }
```

**201 — a render that later succeeds**, once polling catches it (shape returned from `GET /sketches/:id`, not from this endpoint):
```json
{ "status": "COMPLETED", "resultImageUrl": "https://res.cloudinary.com/.../sketch-renders/xyz.jpg", "errorMessage": null }
```
`resultImageUrl` is **our own** Cloudinary URL, not the AI provider's — the backend downloads the provider's result and re-hosts it the moment it completes, so it keeps working long after the provider's own (often temporary) link would have expired. This is also exactly the URL to hand to `images` on `POST /products` for "List as product" — no new endpoint needed for that; the frontend's new-product form just gets pre-filled with this URL.

**400 — the daily cap is hit** (see "Decision 1" below):
```json
{ "status": false, "message": "You've used all 10 AI renders for today — try again tomorrow" }
```

---

## POST `/:id/renders/:renderId/retry`

Only works on a render whose `status` is `FAILED`. Re-attempts with the **same** style/description, as a **new** render row (the failed attempt stays visible in history rather than being overwritten) — and counts toward the daily cap like any other attempt.

**201** — new render, `PROCESSING`. **400** `{ "message": "Only a failed render can be retried" }` if the target render isn't `FAILED`. **404** if the render doesn't exist.

---

## How the AI step works

The frontend never sees any of this — it's entirely behind `POST /:id/renders` and the polling on `GET /:id`.

1. `createRender` builds a prompt from the chosen style + optional description (e.g. *"a professional fashion photograph of a model wearing this exact outfit, studio lighting, full body. Red carpet lighting, dramatic shadows"*) and calls `aiImageProvider.start({ sketchImageUrl, prompt })`.
2. The provider returns a job id immediately; we store it (`providerJobId`) and the render sits `PROCESSING`.
3. Every time anything calls `GET /sketches/:id` while a render is `PROCESSING`, we call `aiImageProvider.checkStatus(providerJobId)`. If it's done, we download the resulting image and re-upload it to our own Cloudinary (`sketch-render` folder), then flip the render to `COMPLETED`. If it failed, we record `errorMessage` and flip to `FAILED`.

**The provider is one file:** [`src/modules/sketch/sketch.ai-provider.ts`](../src/modules/sketch/sketch.ai-provider.ts) exports a single `AiImageProvider` interface (`start` / `checkStatus`) and one concrete implementation. Swapping providers later is a rewrite of that one file — nothing in the service, controller, routes, or the frontend changes.

**The concrete implementation today is [Replicate](https://replicate.com)** — one API token, pay-per-run, a large catalog of hosted image models (including sketch/ControlNet-conditioned ones), and a job lifecycle (`starting → processing → succeeded/failed`) that maps directly onto our own `PROCESSING/COMPLETED/FAILED` states.

**This needs two env vars that aren't set yet**, so right now every render fails immediately with a clear message (exactly as shown above), and nothing else in the app is affected — the server still boots and every other feature works:
```
REPLICATE_API_TOKEN=<your token from replicate.com/account/api-tokens>
REPLICATE_SKETCH_MODEL_VERSION=<a model version id from replicate.com/explore>
```
Pick a model by searching "sketch to image" or "controlnet scribble" on Replicate's model explorer, open its "API" tab to confirm its input field names match `image`/`prompt` (most img2img/ControlNet models do — if yours uses different names, e.g. `control_image`, edit the `input` object in `sketch.ai-provider.ts` to match).

---

## Two decisions that needed making, not just coding

### 1. Cost cap

Every AI render is a paid API call, and there's no revenue yet — same reasoning as the loyalty points program's monthly GMV cap elsewhere in this backend. **A hard cap of 10 renders per seller per day**, configurable without a deploy:
```
SKETCH_MAX_RENDERS_PER_DAY=10
```
Both a fresh render and a retry count toward it. When it's hit, the error the frontend will show is exactly:
> *"You've used all 10 AI renders for today — try again tomorrow"*

Raise or lower this as real usage data comes in — it's one env var, not a code change.

### 2. Figure guide images

The "faint body outline to draw over" needs actual female and male outline image assets — nobody has supplied them yet. Rather than hardcode a placeholder or block the feature on it, `GET /config` simply returns `figureGuides: []` until these two env vars are set:
```
FIGURE_GUIDE_FEMALE_URL=<url to a female body outline image>
FIGURE_GUIDE_MALE_URL=<url to a male body outline image>
```
Upload the two images anywhere reachable by URL (e.g. through `POST /uploads/brand-logo`, which just needs *a* valid purpose bucket, or directly in the Cloudinary dashboard), set the two env vars, and the guide picker will start appearing on the frontend automatically — no code or schema change on either side.
