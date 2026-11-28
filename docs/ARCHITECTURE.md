# Architecture

The deployed application is a modular Node monolith on Vercel serverless functions with Supabase Postgres persistence. Image processing runs only in API routes via `sharp` and deterministic TypeScript-equivalent JS modules; the browser renders and edits the canonical vector model but never performs raster analysis.

## Modules (`api/lib/`)
- `validate-upload.js` — signature, dimension, decoded-pixel and decompression-bomb checks.
- `image` work is split across `threshold.js`, `morph.js`, `skeleton.js`, `contours.js`, `color.js`.
- `geometry.js` — TLS lines, algebraic circles, nonlinear ellipse fit, Catmull-Rom B-splines, measured confidence.
- `model.js` — versioned canonical JSON schema, validation, units/transform.
- `dxf.js` — `@tarikjabiri/dxf` serialization and independent `dxf-parser` reopen audit.
- `pipeline.js` — staged, cancellable job state machine.

## Canonical model
Version `1.0`, independent of DXF. Entities carry id, type, layer, colour, source, fit method, confidence, residual, tolerance, point count and warnings. Regions carry strategy, colour, area, holes and confidence. The original raster is preserved separately and is never embedded in DXF unless the user explicitly requests a project bundle.

## Data retention
Projects, jobs, model versions and exports persist until the owner deletes the project. Owner tokens are random UUIDs stored only in the browser's localStorage. No third-party AI or image service is contacted.

## Known deviations from the reference prompt
The reference stack suggested Python/FastAPI/Redis/Celery. This deployment target provides Node serverless functions and Supabase; the same module boundaries and staged-job behaviour are implemented in Node instead. DWG conversion is disabled because no licensed ODA converter is installed. Docker Compose runs the same Node API and built frontend locally on one machine.
