import { handleOptions, cors, parseBody, safeMessage, sanitizeName } from './lib/util.js';
import { db, requireProject } from './lib/db.js';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  const token = req.headers['x-project-token'];
  const body = parseBody(req);
  try {
    if (req.method === 'GET') {
      const id = req.query?.id;
      if (id) {
        const check = await requireProject(token, id);
        if (check.error) return res.status(check.status).json({ error: check.error });
        const { source_base64, owner_token, ...safe } = check.project;
        return res.status(200).json(safe);
      }
      if (!token) return res.status(401).json({ error: 'Missing project token' });
      const { data, error } = await db().from('projects').select('id,name,source_name,source_mime,source_size,width,height,checksum,created_at,updated_at').eq('owner_token', token).order('updated_at', { ascending: false }).limit(50);
      if (error) throw error;
      return res.status(200).json(data);
    }
    if (req.method === 'PUT') {
      const check = await requireProject(token, body.id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      const patch = { updated_at: new Date().toISOString() };
      if (body.name !== undefined) patch.name = sanitizeName(body.name);
      if (body.settings !== undefined) patch.settings = body.settings;
      if (body.model !== undefined) patch.model = body.model;
      const { data, error } = await db().from('projects').update(patch).eq('id', body.id).select('id,name,settings,model,updated_at').single();
      if (error) throw error;
      return res.status(200).json(data);
    }
    if (req.method === 'DELETE') {
      const check = await requireProject(token, body.id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      await db().from('exports').delete().eq('project_id', body.id);
      await db().from('model_versions').delete().eq('project_id', body.id);
      await db().from('jobs').delete().eq('project_id', body.id);
      const { error } = await db().from('projects').delete().eq('id', body.id);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: safeMessage(err) });
  }
}
