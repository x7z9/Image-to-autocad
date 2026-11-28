import { createClient } from '@supabase/supabase-js';
import supabase from '../db-client.js';

// db-client.js is the platform-provided resilient client. In local/dev environments
// where the service-role key is not injected we fall back to the anon client; all
// application tables are designed to be accessed through the owner-token check
// performed in the API layer, never directly from the browser.
let fallback = null;
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  fallback = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  );
}

export function db() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ? supabase : fallback;
}

export async function requireProject(token, id) {
  if (!token || !id) return { error: 'Missing project credentials', status: 401 };
  const { data, error } = await db().from('projects').select('*').eq('id', id).eq('owner_token', token).maybeSingle();
  if (error) return { error: 'Project lookup failed', status: 500 };
  if (!data) return { error: 'Project not found', status: 404 };
  return { project: data };
}
