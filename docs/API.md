# API reference

All project-scoped endpoints require the `X-Project-Token` header returned by upload. Errors are JSON `{ "error": string, "details"?: unknown }`; internal paths and stack traces are never returned.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/upload` | Validate image signature/dimensions/pixels and create a private project. Body: `{ fileName, mime, fileBase64 }`. |
| GET | `/api/projects` | List projects owned by the current token. |
| GET | `/api/projects?id=…` | Load one project (source bytes omitted). |
| PUT | `/api/projects` | Save name/settings/current model. |
| DELETE | `/api/projects` | Delete project and all jobs, versions and exports. |
| GET | `/api/source?id=…` | Original image bytes, authorized. |
| POST | `/api/preview` | Derived preprocessing preview + quality estimates. |
| POST | `/api/jobs` | Create a staged conversion job. |
| GET | `/api/jobs?id=…` | Job status and partial results. |
| PUT | `/api/jobs` | `cancel` or `retry`. |
| POST | `/api/job-step` | Execute the next real pipeline stage. |
| GET/POST | `/api/model` | List/save versioned canonical models. |
| GET/POST/DELETE | `/api/export` | List/generate/clear exports. |
| GET | `/api/download?id=…` | Authorized artifact download. |
| GET | `/api/dwg` | Capability check (disabled unless a verified converter is configured). |
| GET | `/api/health` | Versions and capability summary. |

Pipeline stages: `decode → preprocess → trace → fit → validate`. Each stage is persisted in the `jobs.result` JSONB column, so progress is measured from completed work and a cancelled job leaves no model.
