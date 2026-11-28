import { handleOptions, cors, safeMessage, sanitizeName } from './lib/util.js';
import { db, requireProject } from './lib/db.js';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const id = req.query?.id;
    if (!id) return res.status(400).json({ error: 'Missing export id' });
    const { data: file, error } = await db().from('exports').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!file) return res.status(404).json({ error: 'Export not found' });
    const token = req.headers['x-project-token'] || req.query?.token;
    const check = await requireProject(token, file.project_id);
    if (check.error) return res.status(check.status).json({ error: check.error });
    const mime = file.kind === 'dxf' ? 'application/dxf' : file.kind === 'svg' ? 'image/svg+xml' : 'application/json';
    res.setHeader('Content-Type', mime + '; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeName(file.filename)}"`);
    return res.status(200).send(file.content);
  } catch (err) {
    return res.status(500).json({ error: safeMessage(err) });
  }
}
