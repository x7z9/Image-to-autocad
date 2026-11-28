import { handleOptions, cors, parseBody, uid, sha256, safeMessage, rateLimit, clientKey, sanitizeName } from './lib/util.js';
import { db } from './lib/db.js';
import { decodeUpload, MAX_FILE_BYTES } from './lib/validate-upload.js';

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!rateLimit('upload:' + clientKey(req), 20)) return res.status(429).json({ error: 'Too many uploads. Try again shortly.' });
  try {
    const body = parseBody(req);
    const { fileName, fileBase64, mime } = body;
    if (!fileBase64 || typeof fileBase64 !== 'string') return res.status(400).json({ error: 'No image data supplied' });
    if (fileBase64.length > Math.ceil(MAX_FILE_BYTES * 4 / 3) + 64) return res.status(413).json({ error: 'File too large' });
    const buffer = Buffer.from(fileBase64, 'base64');
    const decoded = await decodeUpload(buffer, mime || '');
    const token = uid();
    const id = uid();
    const row = {
      id, owner_token: token,
      name: sanitizeName(fileName || 'Untitled image'),
      source_name: sanitizeName(fileName || 'image'),
      source_mime: decoded.mime,
      source_size: buffer.length,
      width: decoded.width, height: decoded.height,
      checksum: decoded.checksum,
      source_base64: buffer.toString('base64'),
      settings: {},
      model: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const { error } = await db().from('projects').insert(row);
    if (error) throw error;
    return res.status(201).json({ id, token, name: row.name, fileName: row.source_name, mime: decoded.mime, size: buffer.length, width: decoded.width, height: decoded.height, checksum: decoded.checksum, exifOrientation: decoded.metadata?.orientation || 1 });
  } catch (err) {
    return res.status(400).json({ error: safeMessage(err) });
  }
}
