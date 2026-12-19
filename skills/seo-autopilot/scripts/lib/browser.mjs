// Shared by pagespeed.mjs and visual-diff.mjs: installs Lighthouse once into a
// cache folder, finds Chrome, and serves a build folder like a real host would.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const LIGHTHOUSE = '13.9.1';
const CACHE = process.env.SEO_AUTOPILOT_CACHE
  || join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'seo-autopilot', `lighthouse-${LIGHTHOUSE}`);

export function ensureTools() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 19)) throw new Error(`Lighthouse needs Node.js 22.19 or newer, this is ${process.versions.node}`);
  if (!existsSync(join(CACHE, 'node_modules', 'lighthouse', 'package.json'))) {
    console.error(`First use: installing Lighthouse ${LIGHTHOUSE} into ${CACHE}`);
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(join(CACHE, 'package.json'), '{"private":true}');
    const run = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', `lighthouse@${LIGHTHOUSE}`], {
      cwd: CACHE, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32',
    });
    if (run.status !== 0) throw new Error('Lighthouse could not be installed (npm install failed)');
  }
  const require = createRequire(join(CACHE, 'package.json'));
  const load = (name) => import(pathToFileURL(require.resolve(name)).href);
  return { load };
}

export async function findChrome(load) {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const { Launcher } = await load('chrome-launcher');
  let found = [];
  try { found = Launcher.getInstallations(); } catch { /* reported below */ }
  if (!found.length) throw new Error('Chrome or Chromium not found. Install it or set CHROME_PATH');
  return found[0];
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.wasm': 'application/wasm',
};

export async function serveFolder(folder) {
  const root = resolve(folder);
  const isFile = async (p) => { try { return (await stat(p)).isFile(); } catch { return false; } };
  const find = async (path) => {
    const base = normalize(join(root, path));
    if (base !== root && !base.startsWith(root + sep)) return null;
    for (const p of path.endsWith('/') ? [join(base, 'index.html')] : [base, `${base}.html`, join(base, 'index.html')]) if (await isFile(p)) return p;
    return null;
  };
  const server = http.createServer(async (req, res) => {
    try {
      let file = await find(decodeURIComponent(new URL(req.url, 'http://x').pathname));
      const status = file ? 200 : 404;
      file ??= (await isFile(join(root, '404.html'))) ? join(root, '404.html') : null;
      if (!file) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
      let body = await readFile(file);
      const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
      const headers = { 'content-type': type, etag: `"${createHash('sha1').update(body).digest('base64url')}"` };
      const hashed = /[.\-_][\w-]{8,}\.\w+$/.test(file) && !file.endsWith('.html');
      headers['cache-control'] = hashed ? 'public, max-age=31536000, immutable' : 'no-cache';
      const accepts = req.headers['accept-encoding'] || '';
      if (/^text|json|xml|javascript|svg|wasm/.test(type) && body.length > 800) {
        if (/\bbr\b/.test(accepts)) { body = brotliCompressSync(body); headers['content-encoding'] = 'br'; }
        else if (/\bgzip\b/.test(accepts)) { body = gzipSync(body); headers['content-encoding'] = 'gzip'; }
        headers.vary = 'accept-encoding';
      }
      headers['content-length'] = body.length;
      res.writeHead(status, headers);
      res.end(body);
    } catch { res.writeHead(500); res.end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { base: `http://localhost:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

export async function openTarget(target) {
  if (/^https?:\/\//i.test(target)) return { base: new URL(target).origin, first: new URL(target).pathname + new URL(target).search, close() {} };
  if (!(await stat(target)).isDirectory()) throw new Error(`${target} is neither a URL nor a folder`);
  return { ...(await serveFolder(target)), first: '/' };
}

export function parseArgs(argv, flags) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { opts._.push(a); continue; }
    const name = a.slice(2);
    if (!(name in flags)) throw new Error(`Unknown option ${a}`);
    if (flags[name] === true) { opts[name] = true; continue; }
    if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`);
    opts[name] = argv[++i];
  }
  return opts;
}

export const slug = (path) => path.replace(/[^\w-]+/g, '_').replace(/^_|_$/g, '') || 'home';
