import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const apiDir = path.join(root, 'api');
const port = Number(process.env.PORT || 4000);

const routes = new Map([
  ['/api/upload', 'upload.js'], ['/api/projects', 'projects.js'], ['/api/source', 'source.js'],
  ['/api/preview', 'preview.js'], ['/api/jobs', 'jobs.js'], ['/api/job-step', 'job-step.js'],
  ['/api/model', 'model.js'], ['/api/export', 'export.js'], ['/api/download', 'download.js'],
  ['/api/dwg', 'dwg.js'], ['/api/health', 'health.js'],
]);

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const route = routes.get(url.pathname);
  if (route) {
    let body = '';
    for await (const chunk of req) body += chunk;
    try { req.body = body ? JSON.parse(body) : {}; } catch { req.body = {}; }
    req.query = Object.fromEntries(url.searchParams);
    try {
      const mod = await import(path.join(apiDir, route));
      await mod.default(req, res);
    } catch (err) {
      res.setHeader('Content-Type', 'application/json');
      res.statusCode = 500;
      res.end(JSON.stringify({ error: 'Local API error' }));
      console.error(err);
    }
    return;
  }
  let file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!file.startsWith(dist)) { res.statusCode = 403; res.end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
  if (!fs.existsSync(file)) { res.statusCode = 404; res.end('Build the frontend first'); return; }
  res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

server.listen(port, () => console.log(`Image-to-CAD Studio local server on http://localhost:${port}`));
