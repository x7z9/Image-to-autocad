import { handleOptions, cors, parseBody, safeMessage, sanitizeName, uid, rateLimit, clientKey } from './lib/util.js';
import { db, requireProject } from './lib/db.js';
import { serializeModelToDXF, auditDXF, generateSVG } from './lib/dxf.js';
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
      const { data, error } = await db().from('exports').select('id,kind,filename,bytes,created_at,audit').eq('project_id', id).order('created_at', { ascending: false }).limit(30);
      if (error) throw error;
      return res.status(200).json(data || []);
    }
    if (req.method === 'POST') {
      if (!rateLimit('export:' + clientKey(req), 60)) return res.status(429).json({ error: 'Too many export requests' });
      const check = await requireProject(token, body.id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      const model = body.model || check.project.model;
      if (!model) return res.status(400).json({ error: 'No vector model to export' });
      const validation = validateModel(model);
      if (!validation.valid) return res.status(400).json({ error: 'Model failed validation', details: validation.errors });
      const base = sanitizeName(body.filename || check.project.name || 'drawing');
      const { text, counts, version } = serializeModelToDXF(model);
      const audit = auditDXF(text, { counts, units: model.transform?.unitCode ?? 0, hatchCount: counts.HATCH || 0 });
      if (!audit.passed) return res.status(422).json({ error: 'DXF audit failed; export withheld', details: audit.errors });
      const report = {
        generatedAt: new Date().toISOString(),
        product: 'Image-to-CAD Studio',
        schemaVersion: model.schemaVersion,
        source: { name: check.project.source_name, mime: check.project.source_mime, bytes: check.project.source_size, width: check.project.width, height: check.project.height, checksum: check.project.checksum },
        mode: model.mode, settings: model.settings, transform: model.transform,
        counts, entityCount: model.entities.length, palette: model.palette || [],
        regions: model.regions || [], removedRegions: model.removedRegions || [],
        fitSummary: model.entities.reduce((acc, e) => { acc[e.fitMethod || 'unknown'] = (acc[e.fitMethod || 'unknown'] || 0) + 1; return acc; }, {}),
        meanConfidence: Number((model.entities.reduce((a, e) => a + (e.confidence || 0), 0) / (model.entities.length || 1)).toFixed(3)),
        warnings: validation.warnings, validation, dxf: { version, audit },
        versions: { dxfWriter: '2.10.1', sharp: '0.35.5', parser: 'dxf-parser 1.1.2' },
        dwg: { enabled: false, reason: 'No licensed ODA File Converter configured; DXF can be opened in AutoCAD and saved as DWG.' },
        disclaimer: 'Heuristic fit scores are estimates, not guaranteed accuracy. Review low-confidence entities before use.',
      };
      const files = [
        { kind: 'dxf', filename: `${base}.dxf`, content: text },
        { kind: 'report', filename: `${base}-report.json`, content: JSON.stringify(report, null, 2) },
        { kind: 'svg', filename: `${base}-preview.svg`, content: generateSVG(model) },
      ];
      if (body.includeSource) files.push({ kind: 'project', filename: `${base}-project.json`, content: JSON.stringify({ model, source: { name: check.project.source_name, mime: check.project.source_mime, base64: check.project.source_base64 }, report }, null, 2) });
      const created = [];
      for (const f of files) {
        const row = { id: uid(), project_id: check.project.id, kind: f.kind, filename: f.filename, content: f.content, bytes: Buffer.byteLength(f.content), audit: f.kind === 'dxf' ? audit : null, created_at: new Date().toISOString() };
        const { data, error } = await db().from('exports').insert(row).select('id,kind,filename,bytes,created_at,audit').single();
        if (error) throw error;
        created.push(data);
      }
      return res.status(201).json({ files: created, report, audit });
    }
    if (req.method === 'DELETE') {
      const check = await requireProject(token, body.id);
      if (check.error) return res.status(check.status).json({ error: check.error });
      const { error } = await db().from('exports').delete().eq('project_id', body.id);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: safeMessage(err) });
  }
}
