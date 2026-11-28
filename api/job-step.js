import { handleOptions, cors, parseBody, safeMessage, rateLimit, clientKey } from './lib/util.js';
import { db, requireProject } from './lib/db.js';
import { STAGES, runStage } from './lib/pipeline.js';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!rateLimit('step:' + clientKey(req), 180)) return res.status(429).json({ error: 'Too many processing steps' });
  const body = parseBody(req);
  try {
    const { data: job, error } = await db().from('jobs').select('*').eq('id', body.id).maybeSingle();
    if (error) throw error;
    if (!job) return res.status(404).json({ error: 'Job not found' });
    if (job.status === 'cancelled') return res.status(200).json(job);
    if (job.status === 'done') return res.status(200).json(job);
    const check = await requireProject(req.headers['x-project-token'], job.project_id);
    if (check.error) return res.status(check.status).json({ error: check.error });
    const stage = STAGES[job.progress] || STAGES[0];
    const prior = job.result || {};
    const partial = await runStage(stage, check.project, job.settings || {}, job.mode, prior);
    const result = { ...prior, ...partial };
    const nextProgress = Math.min(STAGES.length, job.progress + 1);
    const done = nextProgress >= STAGES.length;
    const patch = {
      result, progress: nextProgress,
      status: done ? 'done' : 'running',
      stage: done ? 'complete' : STAGES[nextProgress],
      updated_at: new Date().toISOString(),
    };
    const { data, error: e2 } = await db().from('jobs').update(patch).eq('id', job.id).select('*').single();
    if (e2) throw e2;
    if (done && result.model) {
      await db().from('projects').update({ model: result.model, updated_at: new Date().toISOString() }).eq('id', job.project_id);
      await db().from('model_versions').insert({ id: `${job.id}-v${Date.now()}`, project_id: job.project_id, version: 1, model: result.model, created_at: new Date().toISOString() });
    }
    return res.status(200).json(data);
  } catch (err) {
    const message = safeMessage(err);
    await db().from('jobs').update({ status: 'failed', error: message, updated_at: new Date().toISOString() }).eq('id', body.id);
    return res.status(500).json({ error: message });
  }
}
