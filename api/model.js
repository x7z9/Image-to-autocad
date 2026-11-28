import { handleOptions, cors, parseBody, safeMessage, uid } from './lib/util.js';
import { db, requireProject } from './lib/db.js';
import { validateModel } from './lib/model.js';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  const token = req.headers['x-project-token'];
  const body = parseBody(req);
  try {
    if (req.method === 'GET') {
      const id = body.id || req.query?.id;
      const check = await requireProject(token, id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      const { data, error } = await db().from('model_versions').select('id,version,created_at,model').eq('project_id', id).order('version', { ascending: false }).limit(20);
      if (error) throw error;
      return res.status(200).json({ current: check.project.model, versions: data || [] });
    }
    if (req.method === 'POST') {
      const check = await requireProject(token, body.id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      const model = body.model;
      const validation = validateModel(model);
      if (!validation.valid) return res.status(400).json({ error: 'Model validation failed', details: validation.errors });
      const version = (check.project.version || 0) + 1;
      const { data: v, error } = await db().from('model_versions').insert({ id: uid(), project_id: body.id, version, model, created_at: new Date().toISOString() }).select('*').single();
      if (error) throw error;
      const { error: e2 } = await db().from('projects').update({ model, version, updated_at: new Date().toISOString() }).eq('id', body.id);
      if (e2) throw e2;
      return res.status(201).json({ version, validation, savedAt: v.created_at });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: safeMessage(err) });
  }
}
