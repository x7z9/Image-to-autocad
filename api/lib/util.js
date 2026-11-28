import crypto from 'node:crypto';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const uid = () => crypto.randomUUID();
export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
export const round = (v, n = 4) => Number.isFinite(v) ? Number(v.toFixed(n)) : 0;

export function hexToRgb(hex) {
  const h = String(hex || '#000000').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}

export function aciFromHex(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum > 230) return 7;
  if (r > g && r > b) return 1;
  if (g > r && g > b) return 3;
  if (b > r && b > g) return 5;
  if (r > 150 && g > 150) return 2;
  if (r > 150 && b > 150) return 6;
  if (g > 150 && b > 150) return 4;
  return 7;
}

export function safeMessage(err) {
  const msg = err && err.message ? String(err.message) : 'Operation failed';
  return msg.replace(/\/[A-Za-z0-9._-]{8,}/g, '[path]').slice(0, 240);
}

export function sanitizeName(name, fallback = 'drawing') {
  const base = String(name || fallback).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60);
  return base || fallback;
}

const buckets = new Map();
export function rateLimit(key, limit = 60, windowMs = 60_000) {
  const now = Date.now();
  const rec = buckets.get(key) || { count: 0, reset: now + windowMs };
  if (now > rec.reset) { rec.count = 0; rec.reset = now + windowMs; }
  rec.count += 1;
  buckets.set(key, rec);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
  return rec.count <= limit;
}

export function clientKey(req) {
  const fwd = req.headers['x-forwarded-for'];
  return String(fwd ? fwd.split(',')[0] : (req.socket?.remoteAddress || 'local')).slice(0, 64);
}

export function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  return {};
}

export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Project-Token');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
}

export function handleOptions(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
  return false;
}
