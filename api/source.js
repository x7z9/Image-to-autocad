import { handleOptions, cors, safeMessage } from './lib/util.js';
import { requireProject } from './lib/db.js';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const check = await requireProject(req.headers['x-project-token'], req.query?.id);
    if (check.error) return res.status(check.status).json({ error: check.error });
    const p = check.project;
    const buf = Buffer.from(p.source_base64 || '', 'base64');
    if (!buf.length) return res.status(404).json({ error: 'Source image unavailable' });
    res.setHeader('Content-Type', p.source_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(500).json({ error: safeMessage(err) });
  }
}
