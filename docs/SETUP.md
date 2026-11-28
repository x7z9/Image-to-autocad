# Setup

1. Create a Supabase project and run the table definitions listed in `docs/ARCHITECTURE.md` (or use the provided `supabase_create_table` schema: `projects`, `jobs`, `model_versions`, `exports`).
2. Copy `.env.example` to `.env` and fill the Supabase URL/keys. Never expose the service-role key to the browser.
3. `npm install && npm run build && node server/local.mjs` for a single-machine deployment, or deploy the repository to Vercel with the same environment variables.
4. Visit the app, choose **Try sample** or upload an image, configure a mode, run the staged conversion, edit, then export.

## Retention
Data remains in Supabase until the project is deleted from the UI. Exports are stored as text rows and downloaded through an authorized endpoint. There is no background retention job in this deployment.
