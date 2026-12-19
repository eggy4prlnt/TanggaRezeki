// static.mjs — melayani situs statis (landing index.html, game main.html, src/, assets/) dari folder repo.
// Hanya file dari daftar putih; tanpa directory listing; jalur yang keluar dari root ditolak.
import { stat, readFile } from 'node:fs/promises';
import { resolve, relative, extname, sep, isAbsolute } from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const TOP = new Set(['index.html', 'main.html', 'style.css', 'landing.css', 'landing.js', 'landing-sky.js']);
const DIRS = ['src', 'assets'];

// Jalur URL → jalur file di dalam root, atau null bila tidak boleh dilayani.
export function resolveStatic(root, urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return null; }
  if (p.includes('\0') || p.includes('\\')) return null;
  if (p === '/' || p === '') p = '/index.html';
  const rel = p.replace(/^\/+/, '');
  const parts = rel.split('/');
  if (parts.some(s => s === '..' || s === '.' || s === '' || s.startsWith('.'))) return null;
  if (parts.length === 1 ? !TOP.has(rel) : !DIRS.includes(parts[0])) return null;
  if (!MIME[extname(rel).toLowerCase()]) return null;
  const file = resolve(root, ...parts);
  const r = relative(root, file);
  if (!r || r.startsWith('..') || isAbsolute(r) || r.split(sep)[0] === '..') return null;
  return file;
}

export async function serveStatic(root, req, res) {
  const url = new URL(req.url, 'http://x');
  const file = resolveStatic(root, url.pathname);
  if (!file) return false;
  let st;
  try { st = await stat(file); } catch { return false; }
  if (!st.isFile()) return false;
  const ext = extname(file).toLowerCase();
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const headers = {
    'Content-Type': MIME[ext],
    'ETag': etag,
    // HTML/JS/CSS selalu divalidasi ulang (versi klien harus sama dengan server); gambar boleh di-cache sehari.
    'Cache-Control': ['.html', '.js', '.mjs', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true; }
  const body = req.method === 'HEAD' ? null : await readFile(file);
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  res.end(body ?? undefined);
  return true;
}
