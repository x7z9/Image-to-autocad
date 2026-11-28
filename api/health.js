import { handleOptions, cors } from './lib/util.js';

const APP_VERSION = '1.0.0';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  return res.status(200).json({
    ok: true,
    service: 'Image-to-CAD Studio API',
    versions: { app: APP_VERSION, sharp: '0.35.5', dxfWriter: '2.10.1', dxfParser: '1.1.2' },
    dxf: { version: 'AC1027 (DXF 2013)', hatch: 'SOLID', trueColor: true },
    dwg: { enabled: false },
    privacy: 'Images are processed server-side and stored privately; no third-party AI services are used.',
  });
}
