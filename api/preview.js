import { handleOptions, cors, parseBody, safeMessage, rateLimit, clientKey } from './lib/util.js';
import { db, requireProject } from './lib/db.js';
import { runStage, defaultSettings } from './lib/pipeline.js';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!rateLimit('preview:' + clientKey(req), 120)) return res.status(429).json({ error: 'Too many preview requests' });
  const body = parseBody(req);
  try {
    const check = await requireProject(req.headers['x-project-token'], body.id);
    if (check.error) return res.status(check.status).json({ error: check.error });
    const settings = { ...defaultSettings(body.mode || 'centerline'), ...(body.settings || {}) };
    const result = await runStage('decode', check.project, settings, body.mode || 'centerline');
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({ error: safeMessage(err) });
  }
}
