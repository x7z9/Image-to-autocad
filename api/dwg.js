import { handleOptions, cors } from './lib/util.js';

// Truthful capability check. No converter binary is bundled or configured in this
// deployment, so DWG export is disabled rather than simulating a rename of DXF.
export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  const enabled = Boolean(process.env.ODA_FILE_CONVERTER_PATH);
  if (req.method === 'GET') return res.status(200).json({
    enabled: false,
    configured: enabled,
    reason: enabled
      ? 'Converter path is configured but output has not been verified in this deployment.'
      : 'No licensed ODA File Converter is configured. Export DXF and use Save As in AutoCAD to produce DWG.',
    guidance: 'DXF is a native CAD format and opens directly in AutoCAD, LibreCAD, QCAD and many other applications.',
  });
  return res.status(501).json({ error: 'DWG conversion is not configured. Export DXF and use Save As in AutoCAD.' });
}
