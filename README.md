# Image-to-CAD Studio

Convert raster images into **editable, zero-width CAD geometry** with a validated DXF export. No image is embedded in the drawing, no scale is invented, and no third-party AI service is used.

## Features
- Modes: centreline (topology-preserving thinning), boundary (contours + holes), colour regions (Lab segmentation + SOLID HATCH), mixed (per-region strategy).
- Recognition: LINE, ARC, CIRCLE, ELLIPSE, SPLINE, LWPOLYLINE, POINT and SOLID HATCH with measured fit residuals and confidence.
- Non-destructive preprocessing: crop, rotate, brightness/contrast/gamma, grayscale/invert, Otsu/global/adaptive/edge threshold, denoise, morphology, hole fill, speckle removal.
- Interactive editor: zoom/pan, image overlay, side-by-side view, layers, selection, vertex editing, add/edit primitives, move/duplicate/delete/rotate/mirror/scale, merge/collinear/split/join/convert, undo/redo, palette and region actions.
- Export: DXF 2013 (AC1027), JSON report, SVG preview, optional project bundle; calibration with two picked points, units, origin, Y orientation, rotation and mirroring.
- Validation: canonical model checks plus DXF reopen/audit with an independent parser (counts, layers, units, RGB, hatch loops, zero widths).

## Quick start
```bash
npm install
npm run dev          # frontend
# Deploy API routes to Vercel, or run locally:
npm run build
node server/local.mjs
```
Docker: `cp .env.example .env && docker compose up --build` then open port 3000.

Tests: `npm test`

## Environment
See `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` is server-side only. Database migrations are represented by `supabase_create_table` calls documented in `docs/ARCHITECTURE.md`; tables: `projects`, `jobs`, `model_versions`, `exports`.

## Limitations
- Max upload 2.5 MB / 6000 px / 24 MP decoded.
- DWG is disabled: no licensed ODA File Converter is configured. Export DXF and use Save As in AutoCAD.
- Fit confidence is a measured estimate, not a guarantee of accuracy. Low-confidence entities are highlighted for review.
- AutoCAD itself was not available for interoperability testing; DXF was reopened and audited programmatically.
- Parabolas/hyperbolas are represented as B-splines or tolerance-bounded polylines; DXF has no native entity for them.
