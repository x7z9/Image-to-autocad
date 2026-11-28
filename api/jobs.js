import { handleOptions, cors, parseBody, uid, safeMessage, rateLimit, clientKey } from './lib/util.js';
import { db, requireProject } from './lib/db.js';
import { STAGES, defaultSettings } from './lib/pipeline.js';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  const token = req.headers['x-project-token'];
  const body = parseBody(req);
  try {
    if (req.method === 'POST') {
      if (!rateLimit('jobs:' + clientKey(req), 60)) return res.status(429).json({ error: 'Too many jobs' });
      const check = await requireProject(token, body.id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      const mode = ['centerline', 'boundary', 'color', 'mixed'].includes(body.mode) ? body.mode : 'centerline';
      const settings = { ...defaultSettings(mode), ...(body.settings || {}) };
      const row = {
        id: uid(), project_id: body.id, mode, settings, status: 'queued', stage: STAGES[0],
        progress: 0, error: null, result: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      };
      const { error } = await db().from('jobs').insert(row);
      if (error) throw error;
      return res.status(201).json(row);
    }
    if (req.method === 'GET') {
      if (!body.id && !req.query?.id) return res.status(400).json({ error: 'Missing job id' });
      const { data, error } = await db().from('jobs').select('*').eq('id', body.id || req.query.id).maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Job not found' });
      const check = await requireProject(token, data.project_id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      return res.status(200).json(data);
    }
    if (req.method === 'PUT') {
      const { data: job, error } = await db().from('jobs').select('*').eq('id', body.id).maybeSingle();
      if (error) throw error;
      if (!job) return res.status(404).json({ error: 'Job not found' });
      const check = await requireProject(token, job.project_id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      if (body.action === 'cancel') {
        const { data, error: e2 } = await db().from('jobs').update({ status: 'cancelled', error: 'Cancelled by user', updated_at: new Date().toISOString() }).eq('id', body.id).select('*').single();
        if (e2) throw e2;
        return res.status(200).json(data);
      }
      if (body.action === 'retry') {
        const { data, error: e2 } = await db().from('jobs').update({ status: 'queued', stage: STAGES[0], progress: 0, error: null, result: {}, updated_at: new Date().toISOString() }).eq('id', body.id).select('*').single();
        if (e2) throw e2;
        return res.status(200).json(data);
      }
      return res.status(400).json({ error: 'Unknown job action' });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: safeMessage(err) });
  }
}
