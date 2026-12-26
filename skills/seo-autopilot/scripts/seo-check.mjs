#!/usr/bin/env node
// Checks a finished build folder or a running site for SEO defects.
// No dependencies, Node.js 18+. Exit code: 0 clean, 1 errors found, 2 could not run.

import http from 'node:http';
import https from 'node:https';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const USAGE = `Usage:
  node seo-check.mjs <build-folder>  [--origin https://example.com]
  node seo-check.mjs <url>           [--origin https://example.com]

Options:
  --origin <url>   Public address of the site. Needed when checking a local or
                   preview server whose canonical URLs name the real domain.
  --host <name>    Host header to send, for a local server that picks the site by name
  --max <n>        Page limit (default 300)
  --ignore <a,b>   Rules to leave out, by id
  --no-network     Skip redirect, 404 and crawler-access tests (URL mode)
  --strict         Exit 1 on warnings too
  --json           Machine-readable output
  --baseline <f>   Compare with an earlier --json result and show what changed`;

const RULES = {
  'fetch-failed': ['error', 'Page could not be loaded'],
  'status': ['error', 'Page does not return 200'],
  'title-missing': ['error', 'No <title>'],
  'title-duplicate': ['warn', 'Same title on several pages'],
  'title-length': ['info', 'Title far outside about 50 to 60 characters'],
  'description-missing': ['error', 'No meta description'],
  'description-duplicate': ['warn', 'Same description on several pages'],
  'description-length': ['info', 'Description far outside about 150 to 160 characters'],
  'h1-missing': ['error', 'No <h1>'],
  'h1-multiple': ['warn', 'More than one <h1>'],
  'heading-skip': ['info', 'Heading level skipped'],
  'lang-missing': ['warn', 'No lang attribute on <html>'],
  'viewport-missing': ['warn', 'No viewport meta tag'],
  'canonical-missing': ['warn', 'No canonical'],
  'canonical-multiple': ['error', 'Several canonicals'],
  'canonical-relative': ['warn', 'Canonical is not an absolute URL'],
  'canonical-target': ['error', 'Canonical points to a missing, redirected or noindex page'],
  'canonical-other': ['warn', 'Canonical points to a different page (fine only if this page is a deliberate duplicate)'],
  'canonical-foreign': ['warn', 'Canonical points to another host'],
  'dev-url': ['error', 'Local or placeholder address in canonical, hreflang, Open Graph, structured data or links'],
  'og-missing': ['warn', 'Open Graph tags incomplete'],
  'og-image': ['error', 'Preview image missing or not an absolute URL'],
  'thin-html': ['warn', 'Hardly any text in the initial HTML: JavaScript-only content, or a page that says too little (fine for legal pages)'],
  'placeholder': ['warn', 'Placeholder or leftover text'],
  'jsonld-invalid': ['error', 'Structured data is not valid JSON'],
  'jsonld-none': ['info', 'No JSON-LD in the initial HTML'],
  'jsonld-rating': ['warn', 'Rating or review markup: confirm the reviews are genuine and visible on the page'],
  'jsonld-price': ['warn', 'Price in structured data not found in the visible text'],
  'img-alt': ['warn', 'Image without alt attribute'],
  'img-size': ['info', 'Image without width and height'],
  'img-broken': ['error', 'Image file not found'],
  'link-broken': ['error', 'Internal link leads nowhere'],
  'link-anchor': ['warn', 'Anchor does not exist on the target page'],
  'link-redirect': ['warn', 'Internal link goes through a redirect'],
  'link-form': ['warn', 'Internal link uses another form than the canonical (slash, .html, case)'],
  'orphan': ['warn', 'Indexable page without any internal link to it'],
  'hreflang-code': ['error', 'Invalid language or region code'],
  'hreflang-target': ['error', 'hreflang target missing, redirected or noindex'],
  'hreflang-return': ['error', 'hreflang target does not point back'],
  'hreflang-self': ['warn', 'hreflang set does not include the page itself'],
  'hreflang-default': ['info', 'No x-default'],
  'hreflang-lang': ['warn', '<html lang> differs from the hreflang code of the page'],
  'robots-missing': ['warn', 'No robots.txt'],
  'robots-sitemap': ['warn', 'robots.txt does not name a sitemap'],
  'robots-blocks-all': ['error', 'robots.txt blocks the home page for search crawlers'],
  'robots-noindex': ['error', 'noindex page is blocked in robots.txt, so crawlers never see the noindex'],
  'robots-assets': ['error', 'robots.txt blocks a stylesheet or script needed for rendering'],
  'robots-cloudflare': ['warn', 'Cloudflare adds its own block to robots.txt that shuts out AI crawlers (fine only if this was a decision)'],
  'ai-signal': ['warn', 'robots.txt asks AI systems not to use the site for search or answers'],
  'sitemap-missing': ['error', 'No sitemap found'],
  'sitemap-foreign': ['error', 'Sitemap lists URLs of another host'],
  'sitemap-bad-url': ['error', 'Sitemap lists a missing, redirected, noindex or non-canonical URL'],
  'sitemap-gap': ['warn', 'Indexable page missing from the sitemap'],
  'sitemap-lastmod': ['warn', 'Every lastmod has the same time, which looks like a build timestamp'],
  'sitemap-noise': ['info', 'priority or changefreq present; Google ignores both'],
  'notfound-page': ['warn', 'No 404.html in the build (fine if the host or server provides one)'],
  'soft-404': ['error', 'Unknown path does not return 404 or 410'],
  'https-redirect': ['error', 'http does not redirect to https'],
  'www-duplicate': ['error', 'www and non-www both answer, or the redirect loses the path'],
  'redirect-temporary': ['warn', 'Redirect is temporary (302, 303, 307) where a permanent one is expected'],
  'slash-duplicate': ['warn', 'Same page answers with and without trailing slash'],
  'compression': ['warn', 'HTML is delivered without compression'],
  'bot-blocked': ['warn', 'Crawler user agent gets a different answer than a browser (a hint; real crawlers use other IPs)'],
};

const BOTS = [
  ['Googlebot', 'search', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'],
  ['Bingbot', 'search', 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)'],
  ['OAI-SearchBot', 'AI search', 'OAI-SearchBot/1.0'],
  ['Claude-SearchBot', 'AI search', 'Claude-SearchBot/1.0'],
  ['PerplexityBot', 'AI search', 'PerplexityBot/1.0'],
  ['ChatGPT-User', 'on request', 'ChatGPT-User/1.0'],
  ['Claude-User', 'on request', 'Claude-User/1.0'],
  ['Perplexity-User', 'on request', 'Perplexity-User/1.0'],
  ['GPTBot', 'training', 'GPTBot/1.0'],
  ['ClaudeBot', 'training', 'ClaudeBot/1.0'],
  ['Google-Extended', 'training', null],
];

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 seo-check';
const DEV_URL = /^(https?:)?\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|(www\.)?example\.(com|org|net)|(www\.)?your-?(domain|site)\.[a-z]+)([:/]|$)/i;
const PLACEHOLDER = /lorem ipsum|\b(TODO|FIXME|TBD)\b|\[(your|page|company|brand|site|product) [^\]]{1,40}\]|\{\{[^}]{1,60}\}\}|\[object Object\]|\byour-?(domain|company)\.com\b/gi;
// Unfilled form fields in square brackets, as templates for legal pages leave them. "[email protected]" is Cloudflare's e-mail protection.
const EMPTY_FIELD = /\[\s*(?:(?:platzhalter|placeholder|einfügen|insert)(?![\wäöüß])|(?:firma|firmenname|firmensitz|rechtsform|inhaber(?:in)?|stra(?:ss|ß)e|adresse|anschrift|plz|telefon(?:nummer)?|e-?mail(?:-?adresse)?(?!\s+protected)|uid(?:-nummer)?|ust-?id(?:nr)?|mwst-?nummer|handelsregister|company name|legal name|street|postal code|zip code|phone(?: number)?|vat(?: number| id)?)(?=[\s\]/,.:]))[^\]]{0,80}\]?/gi;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', euro: '€' };
const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
});
const squash = (s) => decode(s).replace(/\s+/g, ' ').trim();

function parseHtml(html) {
  const doc = { lang: '', title: null, metas: [], links: [], anchors: [], images: [], assets: [], headings: [], jsonld: [], ids: new Set(), text: '' };
  const attrRe = /\s*([^\s=>/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?|\s*["'/]/y;
  const lower = html.toLowerCase();
  let pos = 0, skip = 0, svg = 0, heading = null;
  const text = [];
  const addText = (t) => { if (!skip && t) { text.push(t); if (heading) heading.text += t; } };
  while (pos < html.length) {
    const lt = html.indexOf('<', pos);
    if (lt < 0) { addText(html.slice(pos)); break; }
    addText(html.slice(pos, lt));
    if (html.startsWith('<!--', lt)) { const e = html.indexOf('-->', lt + 4); pos = e < 0 ? html.length : e + 3; continue; }
    const tag = /^<(\/?)([a-z][a-z\d:-]*)/i.exec(html.slice(lt, lt + 64));
    if (!tag) {
      const bang = html[lt + 1] === '!' || html[lt + 1] === '?';
      const e = bang ? html.indexOf('>', lt) : lt;
      if (!bang) addText('<');
      pos = e < 0 ? html.length : e + 1;
      continue;
    }
    const name = tag[2].toLowerCase();
    let p = lt + tag[0].length;
    const attrs = {};
    while (p < html.length && html[p] !== '>') {
      attrRe.lastIndex = p;
      const m = attrRe.exec(html);
      if (!m || m[0] === '') { p++; continue; }
      if (m[1]) attrs[m[1].toLowerCase()] ??= decode(m[2] ?? m[3] ?? m[4] ?? '');
      p = attrRe.lastIndex;
    }
    pos = p + 1;
    if (tag[1]) {
      if ((name === 'noscript' || name === 'template') && skip) skip--;
      if (name === 'svg' && svg) svg--;
      if (heading && name === heading.tag) { heading.text = squash(heading.text); doc.headings.push(heading); heading = null; }
      text.push(' ');
      continue;
    }
    if (attrs.id) doc.ids.add(attrs.id);
    if (name === 'a' && attrs.name) doc.ids.add(attrs.name);
    if (['script', 'style', 'textarea', 'title'].includes(name)) {
      let end = lower.indexOf(`</${name}`, pos);
      if (end < 0) end = html.length;
      const raw = html.slice(pos, end);
      if (name === 'script' && attrs.src) doc.assets.push(attrs.src);
      if (name === 'title' && !svg && doc.title === null) doc.title = squash(raw);
      if (name === 'script' && /^application\/ld\+json/i.test(attrs.type || '')) doc.jsonld.push(raw);
      pos = html.indexOf('>', end) + 1 || html.length;
      continue;
    }
    if (name === 'noscript' || name === 'template') skip++;
    else if (name === 'svg' && html[p - 1] !== '/') svg++;
    else if (name === 'html') doc.lang = attrs.lang || '';
    else if (name === 'meta') doc.metas.push(attrs);
    else if (name === 'link') { doc.links.push(attrs); if (/\bstylesheet\b/i.test(attrs.rel || '') && attrs.href) doc.assets.push(attrs.href); }
    else if (name === 'a' && attrs.href !== undefined) doc.anchors.push(attrs);
    else if (name === 'img' && !skip) doc.images.push(attrs);
    else if (/^h[1-6]$/.test(name) && !skip) heading = { tag: name, level: +name[1], text: '' };
    text.push(' ');
  }
  doc.text = squash(text.join(''));
  return doc;
}

const metaOf = (doc, key) => doc.metas.find((m) => (m.name || m.property || '').toLowerCase() === key)?.content?.trim();

function parseRobots(txt) {
  const groups = [];
  const sitemaps = [];
  const signals = [];
  let current = null, lastWasAgent = false;
  for (const line of txt.split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(#.*)?$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2];
    if (key === 'sitemap') { sitemaps.push(value); continue; }
    if (key === 'user-agent') {
      if (!lastWasAgent) groups.push(current = { agents: [], rules: [] });
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === 'content-signal' || key === 'content-usage') signals.push({ agents: current?.agents ?? ['*'], name: m[1], value });
    if (current && (key === 'allow' || key === 'disallow') && value) current.rules.push({ allow: key === 'allow', path: value });
  }
  return { groups, sitemaps, signals };
}

// The part Cloudflare puts in front of the site's own file. It exists only in the live answer.
function cloudflareBlock(txt) {
  const m = /#\s*BEGIN Cloudflare Managed content([\s\S]*?)(?:#\s*END Cloudflare Managed content|$)/i.exec(txt);
  return m && { managed: parseRobots(m[1]), own: parseRobots(txt.replace(m[0], '')) };
}

function isAllowed(robots, bot, path) {
  const token = bot.toLowerCase();
  let groups = robots.groups.filter((g) => g.agents.includes(token));
  if (!groups.length) groups = robots.groups.filter((g) => g.agents.includes('*'));
  let best = null;
  for (const rule of groups.flatMap((g) => g.rules)) {
    const re = new RegExp('^' + rule.path.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$$/, '$').replace(/\$(?!$)/g, '\\$'));
    if (!re.test(path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}

function parseSitemap(xml) {
  const pick = (block, tag) => {
    const m = new RegExp(`<${tag}>\\s*(?:<!\\[CDATA\\[)?\\s*([^<\\]]+)`, 'i').exec(block);
    return m ? decode(m[1].trim()) : null;
  };
  const blocks = (tag) => xml.match(new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`, 'gi')) || [];
  return {
    children: blocks('sitemap').map((b) => pick(b, 'loc')).filter(Boolean),
    urls: blocks('url').map((b) => ({
      loc: pick(b, 'loc'), lastmod: pick(b, 'lastmod'),
      alternates: (b.match(/<xhtml:link\b[^>]*>/gi) || []).map((t) => ({ hreflang: /hreflang=["']([^"']+)/i.exec(t)?.[1], href: decode(/href=["']([^"']+)/i.exec(t.replace(/hreflang=/i, ''))?.[1] || '') })).filter((a) => a.hreflang && a.href),
    })).filter((u) => u.loc),
    noise: /<(priority|changefreq)>/i.test(xml),
  };
}

async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await fn(queue.shift()); }));
}

const safeDecode = (p) => { try { return decodeURIComponent(p); } catch { return p; } };

async function openFolder(root) {
  const files = new Set();
  for (const e of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (e.isFile()) files.add('/' + relative(root, join(e.parentPath ?? e.path, e.name)).split(sep).join('/'));
  }
  const toFile = (path) => {
    const p = safeDecode(path);
    const tries = p.endsWith('/') ? [p + 'index.html'] : [p, p + '.html', p + '/index.html'];
    return tries.find((t) => files.has(t));
  };
  const toPath = (file) => encodeURI(file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, ''));
  return {
    seeds: [...files].filter((f) => f.endsWith('.html') && !/^\/(404|500|_[^/]*)(\/index)?\.html$/.test(f)).map(toPath),
    has404: files.has('/404.html') || files.has('/404/index.html'),
    async get(path) {
      const file = toFile(path);
      if (!file) return { status: 404 };
      const isText = /\.(html|xml|txt)$/.test(file);
      return {
        status: 200, key: file.endsWith('.html') ? toPath(file) : path, html: file.endsWith('.html'),
        body: isText ? await readFile(join(root, file), 'utf8') : '', headers: new Headers(),
      };
    },
  };
}

let hostHeader;

async function request(url, ua = BROWSER_UA) {
  if (hostHeader) return requestWithHost(new URL(url), ua);
  const res = await fetch(url, {
    redirect: 'manual', signal: AbortSignal.timeout(20000),
    headers: { 'user-agent': ua, accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
  });
  const type = res.headers.get('content-type') || '';
  const wanted = /html|xml|text\/plain/.test(type);
  const body = wanted ? await res.text() : '';
  if (!wanted) await res.body?.cancel();
  return { status: res.status, headers: res.headers, body, html: /html/.test(type), location: res.headers.get('location') };
}

// fetch() does not allow a custom Host header, node:http does.
function requestWithHost(url, ua) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.get(url, { headers: { host: hostHeader, 'user-agent': ua, accept: 'text/html,*/*;q=0.8' }, timeout: 20000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => {
        const type = res.headers['content-type'] || '';
        resolve({
          status: res.statusCode, headers: new Headers(Object.entries(res.headers).map(([k, v]) => [k, String(v)])),
          body: /html|xml|text\/plain/.test(type) ? Buffer.concat(chunks).toString('utf8') : '',
          html: /html/.test(type), location: res.headers.location ?? null,
        });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function openSite(base) {
  return {
    seeds: ['/'],
    async get(path) {
      for (let attempt = 0; ; attempt++) {
        try {
          const r = await request(new URL(path, base));
          return { ...r, key: path };
        } catch (error) {
          if (attempt) return { status: 0, error: error.cause?.code || error.message };
        }
      }
    },
  };
}

async function check(target, opts = {}) {
  const isUrl = /^https?:\/\//i.test(target);
  hostHeader = opts.host;
  const max = opts.max || 300;
  const site = isUrl ? openSite(new URL(target).origin) : await openFolder(target);
  const findings = [];
  const unchecked = [];
  const add = (rule, page, detail = '') => {
    if (!opts.ignore?.includes(rule)) findings.push({ rule, level: RULES[rule][0], page, detail });
  };

  const robotsRes = await site.get('/robots.txt');
  const robotsOk = robotsRes.status === 200 && !robotsRes.html;
  const robots = parseRobots(robotsOk ? robotsRes.body : '');

  const home = await site.get('/');
  const homeCanonical = home.html ? parseHtml(home.body).links.find((l) => /\bcanonical\b/i.test(l.rel || ''))?.href : null;
  let origin = opts.origin ? new URL(opts.origin).origin : null;
  if (!origin && isUrl) origin = new URL(target).origin;
  if (!origin) {
    const hint = [homeCanonical, robots.sitemaps[0]].find((u) => /^https?:\/\//i.test(u || ''));
    origin = hint ? new URL(hint).origin : 'https://unknown.invalid';
    if (!hint) unchecked.push('Absolute URLs: the public address is unknown, pass --origin');
  }
  const hosts = new Set([new URL(origin).host]);
  if (isUrl) hosts.add(new URL(target).host);
  const toInternal = (href, from) => {
    let url;
    try { url = new URL(href, origin + from); } catch { return null; }
    if (!/^https?:$/.test(url.protocol) || !hosts.has(url.host)) return null;
    return { path: url.pathname, hash: safeDecode(url.hash.slice(1)) };
  };

  const sitemapUrls = [];
  let sitemapFound = false, sitemapNoise = false;
  const sitemapQueue = robots.sitemaps.length ? [...robots.sitemaps] : ['/sitemap.xml', '/sitemap-index.xml', '/sitemap_index.xml'];
  const sitemapSeen = new Set();
  while (sitemapQueue.length && sitemapSeen.size < 50) {
    const inner = toInternal(sitemapQueue.shift(), '/');
    if (!inner || sitemapSeen.has(inner.path)) continue;
    sitemapSeen.add(inner.path);
    const res = await site.get(inner.path);
    if (res.status !== 200 || !/<(urlset|sitemapindex)/i.test(res.body)) continue;
    sitemapFound = true;
    const map = parseSitemap(res.body);
    sitemapNoise ||= map.noise;
    sitemapQueue.push(...map.children);
    sitemapUrls.push(...map.urls);
  }

  const results = new Map();
  const pages = new Map();
  const inbound = new Map();
  const queued = new Set();
  let frontier = [];
  let truncated = false;
  const enqueue = (path) => {
    if (queued.has(path)) return;
    if (queued.size >= max) { truncated = true; return; }
    queued.add(path);
    frontier.push(path);
  };
  site.seeds.forEach(enqueue);
  for (const u of sitemapUrls) {
    for (const href of [u.loc, ...u.alternates.map((a) => a.href)]) { const inner = toInternal(href, '/'); if (inner) enqueue(inner.path); }
  }

  while (frontier.length) {
    const batch = frontier;
    frontier = [];
    await pool(batch, 5, async (path) => {
      const res = path === '/' ? { ...home, key: home.key ?? '/' } : await site.get(path);
      results.set(path, res);
      if (res.status >= 300 && res.status < 400 && res.location) {
        const next = toInternal(res.location, path);
        if (next) { res.redirectPath = next.path; enqueue(next.path); }
        return;
      }
      if (res.status !== 200 || !res.html || pages.has(res.key)) return;
      const doc = parseHtml(res.body);
      const refresh = doc.metas.find((m) => /^refresh$/i.test(m['http-equiv'] || '') && /url=/i.test(m.content || ''));
      if (refresh) {
        const next = toInternal(refresh.content.replace(/^.*?url=\s*['"]?/i, '').replace(/['"]$/, ''), path);
        if (next) { res.redirectPath = next.path; res.status = 301; enqueue(next.path); return; }
      }
      const directives = `${metaOf(doc, 'robots') || ''},${metaOf(doc, 'googlebot') || ''},${res.headers.get('x-robots-tag') || ''}`;
      const page = { path: res.key, doc, noindex: /\b(noindex|none)\b/i.test(directives), headers: res.headers };
      pages.set(res.key, page);
      page.targets = doc.anchors.map((a) => toInternal(a.href, res.key)).filter(Boolean);
      for (const t of page.targets) enqueue(t.path);
      for (const l of doc.links) {
        if (!(/\bcanonical\b/i.test(l.rel || '') || l.hreflang) || !l.href) continue;
        const inner = toInternal(l.href, res.key);
        if (inner) enqueue(inner.path);
      }
    });
  }
  if (truncated) unchecked.push(`Pages beyond the limit of ${max}: raise --max for a full run; orphan and sitemap coverage checks were skipped`);

  const pageAt = (path) => { const r = results.get(path); return r && r.status === 200 ? pages.get(r.key) : undefined; };
  const stateOf = (path) => {
    const r = results.get(path);
    if (!r) return 'unknown';
    if (r.redirectPath || (r.status >= 300 && r.status < 400)) return 'redirect';
    if (r.status !== 200) return 'missing';
    const p = pages.get(r.key);
    return p?.noindex ? 'noindex' : 'ok';
  };
  const resolveLater = async (path) => {
    if (!results.has(path)) {
      const r = await site.get(path);
      results.set(path, r);
      if (r.status >= 300 && r.status < 400) r.redirectPath = r.location;
    }
    return stateOf(path);
  };

  const titles = new Map(), descriptions = new Map();
  const group = (map, key, path) => map.set(key, [...(map.get(key) || []), path]);
  const ogImages = new Map();
  let anyExternalHreflang = false;

  for (const [path, res] of results) {
    if (res.status === 0) add('fetch-failed', path, res.error);
    else if (path === '/' && res.status !== 200 && !res.redirectPath) add('status', path, `status ${res.status}`);
  }

  const sitemapAlternates = new Map();
  for (const u of sitemapUrls) {
    const key = results.get(toInternal(u.loc, '/')?.path)?.key;
    if (key && u.alternates.length) sitemapAlternates.set(key, u.alternates);
  }

  for (const page of pages.values()) {
    const { doc, path } = page;
    page.canonicals = doc.links.filter((l) => /\bcanonical\b/i.test(l.rel || ''));
    page.alternates = doc.links.filter((l) => /\balternate\b/i.test(l.rel || '') && l.hreflang);
    if (!page.alternates.length) page.alternates = sitemapAlternates.get(path) || [];
    const canonical = page.canonicals[0]?.href;
    page.canonicalPath = canonical ? toInternal(canonical, path)?.path : undefined;

    if (!doc.title) add('title-missing', path);
    if (!doc.lang) add('lang-missing', path);
    if (!metaOf(doc, 'viewport')) add('viewport-missing', path);
    const h1 = doc.headings.filter((h) => h.level === 1);
    if (!h1.length) add('h1-missing', path);
    if (h1.length > 1) add('h1-multiple', path, `${h1.length}×`);
    const skipAt = doc.headings.findIndex((h, i) => i && h.level > doc.headings[i - 1].level + 1);
    if (skipAt > 0) add('heading-skip', path, `h${doc.headings[skipAt - 1].level} → h${doc.headings[skipAt].level} "${doc.headings[skipAt].text.slice(0, 40)}"`);
    const words = doc.text.split(' ').length;
    if (words < 60 && !page.noindex) add('thin-html', path, `${words} words`);
    const prose = `${doc.title} ${metaOf(doc, 'description') || ''} ${doc.text}`;
    const leftover = [...prose.matchAll(PLACEHOLDER), ...prose.matchAll(EMPTY_FIELD)].map((m) => `"${m[0]}"`);
    if (leftover.length) add('placeholder', path, `${leftover.length}× ${[...new Set(leftover)].slice(0, 3).join(', ')}`);

    const noAlt = doc.images.filter((i) => i.alt === undefined);
    if (noAlt.length) add('img-alt', path, `${noAlt.length}× e.g. ${noAlt[0].src || '(no src)'}`.slice(0, 120));
    const noSize = doc.images.filter((i) => !i.width || !i.height);
    if (noSize.length) add('img-size', path, `${noSize.length}×`);
    if (!isUrl) {
      for (const src of new Set(doc.images.map((i) => i.src).filter((s) => s && !s.startsWith('data:')))) {
        const inner = toInternal(src, path);
        if (inner && !inner.path.startsWith('/_') && (await site.get(inner.path)).status !== 200) add('img-broken', path, src);
      }
    }

    const suspects = [canonical, ...page.alternates.map((l) => l.href), metaOf(doc, 'og:url'), metaOf(doc, 'og:image'), ...doc.anchors.map((a) => a.href)];
    const dev = suspects.find((u) => u && DEV_URL.test(u) && !(isUrl && toInternal(u, path) && new URL(target).host === new URL(u, origin).host));
    if (dev) add('dev-url', path, dev);

    for (const t of page.targets) {
      const r = results.get(t.path);
      if (r && r.status === 200 && r.key !== path) inbound.set(r.key, (inbound.get(r.key) || 0) + 1);
      if (r?.redirectPath) { const end = results.get(r.redirectPath); if (end?.key) inbound.set(end.key, (inbound.get(end.key) || 0) + 1); }
    }

    const types = new Set();
    const prices = new Set();
    const visit = (node) => {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node || typeof node !== 'object') return;
      [node['@type']].flat().filter(Boolean).forEach((t) => types.add(String(t)));
      for (const key of ['price', 'lowPrice']) if (node[key] !== undefined && typeof node[key] !== 'object') prices.add(String(node[key]));
      Object.values(node).forEach(visit);
    };
    for (const raw of doc.jsonld) {
      try { visit(JSON.parse(raw)); } catch (e) { add('jsonld-invalid', path, e.message.slice(0, 100)); }
      const url = /"(https?:\/\/[^"]+)"/g;
      for (let m; (m = url.exec(raw));) if (DEV_URL.test(m[1]) && !(isUrl && new URL(target).host === new URL(m[1]).host)) { add('dev-url', path, `JSON-LD ${m[1]}`); break; }
    }
    page.types = [...types];
    if (types.has('AggregateRating') || types.has('Review')) add('jsonld-rating', path);
    const digits = doc.text.replace(/(\d)[’' \u00a0\u202f.,](?=\d{3}(\D|$))/g, '$1');
    for (const price of prices) {
      const [whole, cents = ''] = String(price).replace(',', '.').split('.');
      if (!/^\d+$/.test(whole) || Number(price) === 0) continue;
      const tail = Number(cents) ? `[.,]${cents.padEnd(2, '0')}` : '';
      if (!new RegExp(`(^|\\D)${whole}${tail}(?!\\d)`).test(digits)) add('jsonld-price', path, price);
    }

    if (page.noindex) {
      if (robotsOk && !isAllowed(robots, 'Googlebot', path)) add('robots-noindex', path);
      continue;
    }

    if (!doc.jsonld.length) add('jsonld-none', path);
    if (doc.title) {
      group(titles, doc.title, path);
      if (doc.title.length < 15 || doc.title.length > 70) add('title-length', path, `${doc.title.length}`);
    }
    const description = metaOf(doc, 'description');
    if (!description) add('description-missing', path);
    else {
      group(descriptions, description, path);
      if (description.length < 70 || description.length > 180) add('description-length', path, `${description.length}`);
    }
    const missingOg = ['og:title', 'og:description', 'og:url', 'og:image'].filter((k) => !metaOf(doc, k));
    if (missingOg.length) add('og-missing', path, missingOg.join(', '));
    const image = metaOf(doc, 'og:image');
    if (image && !/^https?:\/\//i.test(image)) add('og-image', path, `not absolute: ${image}`);
    else if (image && toInternal(image, path)) group(ogImages, toInternal(image, path).path, path);

    if (!canonical) add('canonical-missing', path);
    else if (page.canonicals.length > 1) add('canonical-multiple', path);
    else if (!/^https?:\/\//i.test(canonical)) add('canonical-relative', path, canonical);
    else if (page.canonicalPath === undefined) { if (!DEV_URL.test(canonical)) add('canonical-foreign', path, canonical); }
    else {
      const state = await resolveLater(page.canonicalPath);
      if (state !== 'ok') add('canonical-target', path, `${page.canonicalPath} (${state})`);
      else if (results.get(page.canonicalPath).key !== path) add('canonical-other', path, page.canonicalPath);
    }
  }

  for (const page of pages.values()) {
    const seen = new Set();
    for (const t of page.targets) {
      const id = `${t.path}#${t.hash}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const state = stateOf(t.path);
      if (state === 'missing') { if (results.get(t.path).status !== 0) add('link-broken', page.path, `${t.path} (${results.get(t.path).status})`); }
      else if (state === 'redirect') add('link-redirect', page.path, `${t.path} → ${results.get(t.path).redirectPath || results.get(t.path).location}`);
      else {
        const dest = pageAt(t.path);
        if (!dest) continue;
        if (t.hash && t.hash !== 'top' && !dest.doc.ids.has(t.hash)) add('link-anchor', page.path, `${t.path}#${t.hash}`);
        if (dest.canonicalPath && dest.canonicalPath !== t.path && results.get(dest.canonicalPath)?.key === dest.path) add('link-form', page.path, `${t.path} instead of ${dest.canonicalPath}`);
      }
    }

    if (page.noindex || !page.alternates.length) continue;
    let self = null;
    for (const alt of page.alternates) {
      const code = alt.hreflang.toLowerCase();
      if (code !== 'x-default' && (!/^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?$/.test(code) || /-(uk|eu|la)$/.test(code))) add('hreflang-code', page.path, alt.hreflang);
      const inner = toInternal(alt.href, page.path);
      if (!inner) { anyExternalHreflang = true; continue; }
      const state = await resolveLater(inner.path);
      if (state !== 'ok') { add('hreflang-target', page.path, `${alt.hreflang} ${inner.path} (${state})`); continue; }
      const dest = pageAt(inner.path);
      if (!dest) continue;
      if (dest === page) { if (code !== 'x-default') self = code; continue; }
      if (code !== 'x-default' && !dest.alternates.some((b) => { const t = toInternal(b.href, dest.path); return t && results.get(t.path)?.key === page.path; })) add('hreflang-return', page.path, inner.path);
    }
    if (!self) add('hreflang-self', page.path);
    else if (page.doc.lang && page.doc.lang.toLowerCase().split('-')[0] !== self.split('-')[0]) add('hreflang-lang', page.path, `lang=${page.doc.lang}, hreflang=${self}`);
    if (!page.alternates.some((a) => a.hreflang.toLowerCase() === 'x-default')) add('hreflang-default', page.path);
  }
  if (anyExternalHreflang) unchecked.push('hreflang targets on other domains');

  for (const [t, list] of titles) if (list.length > 1) add('title-duplicate', list[0], `"${t.slice(0, 60)}" also on ${list.slice(1, 4).join(', ')}${list.length > 4 ? ` +${list.length - 4}` : ''}`);
  for (const [d, list] of descriptions) if (list.length > 1) add('description-duplicate', list[0], `"${d.slice(0, 50)}" also on ${list.slice(1, 4).join(', ')}${list.length > 4 ? ` +${list.length - 4}` : ''}`);
  await pool([...ogImages].slice(0, 100), 5, async ([image, list]) => {
    const r = await site.get(image);
    if (r.status !== 200) add('og-image', list[0], `${image} (${r.status || r.error})${list.length > 1 ? ` on ${list.length} pages` : ''}`);
  });

  if (!robotsOk) add('robots-missing', '/robots.txt', robotsRes.status === 200 ? 'answers with an HTML page' : '');
  else {
    if (!robots.sitemaps.length) add('robots-sitemap', '/robots.txt');
    for (const bot of ['Googlebot', 'Bingbot']) if (!isAllowed(robots, bot, '/')) add('robots-blocks-all', '/robots.txt', bot);
    const assets = new Set([...pages.values()].flatMap((p) => p.doc.assets.map((a) => toInternal(a, p.path)?.path)).filter(Boolean));
    const blocked = [...assets].filter((a) => !isAllowed(robots, 'Googlebot', a));
    if (blocked.length) add('robots-assets', '/robots.txt', blocked.slice(0, 3).join(', '));
    const cloudflare = cloudflareBlock(robotsRes.body);
    const shutOut = cloudflare ? BOTS.filter(([name]) => !isAllowed(cloudflare.managed, name, '/')) : [];
    if (shutOut.length) {
      const surprise = shutOut.filter(([name]) => isAllowed(cloudflare.own, name, '/')).length;
      add('robots-cloudflare', '/robots.txt', `${shutOut.map(([name, purpose]) => `${name} (${purpose})`).join(', ')}${surprise ? "; the site's own rules allow them" : ''}`);
    }
    for (const signal of robots.signals) {
      const refused = signal.value.split(/[,;]/).map((x) => x.trim()).filter((x) => /^(search|ai-input)\s*=\s*(no?|\?0)$/i.test(x));
      if (refused.length) add('ai-signal', '/robots.txt', `${signal.name}: ${refused.join(', ')} (for ${signal.agents.join(', ')})`);
    }
  }

  const inSitemap = new Set();
  if (!sitemapFound) add('sitemap-missing', '/');
  for (const u of sitemapUrls) {
    const inner = toInternal(u.loc, '/');
    if (!inner) { add('sitemap-foreign', u.loc); continue; }
    if (!results.has(inner.path)) continue;
    const state = stateOf(inner.path);
    const page = pageAt(inner.path);
    if (page) inSitemap.add(page.path);
    if (state !== 'ok') add('sitemap-bad-url', inner.path, state);
    else if (page?.canonicalPath && page.canonicalPath !== inner.path) add('sitemap-bad-url', inner.path, `canonical is ${page.canonicalPath}`);
  }
  const lastmods = sitemapUrls.map((u) => u.lastmod).filter(Boolean);
  if (lastmods.length > 3 && new Set(lastmods).size === 1 && /T\d/.test(lastmods[0])) add('sitemap-lastmod', '/', lastmods[0]);
  if (sitemapNoise) add('sitemap-noise', '/');

  if (!truncated) {
    for (const page of pages.values()) {
      const isCopy = page.canonicalPath !== undefined && results.get(page.canonicalPath)?.key !== page.path;
      if (page.noindex || isCopy) continue;
      if (sitemapFound && !inSitemap.has(page.path)) add('sitemap-gap', page.path);
      if (page.path !== '/' && !inbound.get(page.path)) add('orphan', page.path);
    }
  }

  const bots = BOTS.map(([name, purpose]) => ({ name, purpose, robots: isAllowed(robots, name, '/') ? 'allowed' : 'blocked' }));
  const local = isUrl && /^(localhost|\d+\.\d+\.\d+\.\d+|\[.*\])$|\.(local|localhost|test)$/.test(new URL(target).hostname);

  if (!isUrl) {
    if (!site.has404) add('notfound-page', '/');
    unchecked.push('Redirects, real 404 status, compression and crawler blocking: run again against the live address');
  } else if (opts.network !== false) {
    const base = new URL(target);
    const missing = await site.get(`/seo-check-${Date.now().toString(36)}/`);
    if (missing.status >= 200 && missing.status < 400) add('soft-404', '/…unknown…/', `status ${missing.status}${missing.location ? ` → ${missing.location}` : ''}`);
    for (const p of [...pages.keys()].filter((x) => x !== '/' && !/\.[a-z]+$/.test(x)).slice(0, 3)) {
      const twin = p.endsWith('/') ? p.slice(0, -1) : `${p}/`;
      if ((await site.get(twin)).status === 200) add('slash-duplicate', p, twin);
    }
    if (local) unchecked.push('HTTPS, www, compression and crawler blocking: this is a local server, run again against the live address');
    else {
      if (home.status === 200 && !home.headers.get('content-encoding')) add('compression', '/');
      const sample = [...pages.keys()].find((p) => p !== '/') || '/';
      const testRedirect = async (url, rule, optional) => {
        let r;
        try { r = await request(url); } catch (e) {
          if (!optional) unchecked.push(`${url}: ${e.cause?.code || e.message}`);
          return;
        }
        const to = r.location ? new URL(r.location, url) : null;
        const isRedirect = r.status >= 300 && r.status < 400 && to;
        if (!isRedirect) { if (r.status === 200) add(rule, String(url), 'answers with 200'); return; }
        if (rule === 'https-redirect' && to.protocol !== 'https:') add(rule, String(url), `→ ${to}`);
        if (rule === 'www-duplicate' && to.pathname.replace(/\/$/, '') !== url.pathname.replace(/\/$/, '')) add(rule, String(url), `path lost → ${to}`);
        if (![301, 308].includes(r.status)) add('redirect-temporary', String(url), `${r.status} → ${to}`);
      };
      if (base.protocol === 'https:') await testRedirect(new URL(`http://${base.host}${sample}`), 'https-redirect');
      const other = base.hostname.startsWith('www.') ? base.hostname.slice(4) : `www.${base.hostname}`;
      if (other.startsWith('www.') ? base.hostname.split('.').length === 2 : true) await testRedirect(new URL(`https://${other}${sample}`), 'www-duplicate', true);
      for (const [name, , ua] of BOTS) {
        if (!ua) continue;
        const entry = bots.find((b) => b.name === name);
        try { entry.probe = (await request(new URL('/', base), ua)).status; } catch (e) { entry.probe = e.cause?.code || 'failed'; }
        if (entry.probe !== home.status) add('bot-blocked', '/', `${name}: ${entry.probe}, browser: ${home.status}`);
      }
    }
  }
  unchecked.push('Speed for real users, rankings, indexing, search volume, and whether claims are true');

  return {
    target, origin,
    pages: [...pages.values()].map((p) => ({ path: p.path, noindex: p.noindex, title: p.doc.title, description: metaOf(p.doc, 'description') ?? null, canonical: p.canonicals[0]?.href ?? null, h1: p.doc.headings.find((h) => h.level === 1)?.text ?? null, types: p.types, inbound: inbound.get(p.path) || 0 })),
    findings, bots, signals: robots.signals, unchecked,
  };
}

function compare(old, now) {
  const before = new Map(old.pages.map((p) => [p.path, p])), after = new Map(now.pages.map((p) => [p.path, p]));
  const changes = [];
  for (const [path, p] of before) {
    const q = after.get(path);
    if (!q) { changes.push(`page gone: ${path}`); continue; }
    if (p.noindex !== q.noindex) changes.push(`${path} is now ${q.noindex ? 'NOINDEX' : 'indexable'}`);
    for (const key of ['canonical', 'title', 'description', 'h1']) if (p[key] !== q[key]) changes.push(`${path} ${key}: "${p[key] ?? ''}" → "${q[key] ?? ''}"`);
    const lost = p.types.filter((t) => !q.types.includes(t));
    if (lost.length) changes.push(`${path} lost structured data: ${lost.join(', ')}`);
  }
  for (const path of after.keys()) if (!before.has(path)) changes.push(`new page: ${path}`);
  const id = (f) => `${f.rule} ${f.page}`;
  const oldIds = new Set(old.findings.map(id)), newIds = new Set(now.findings.map(id));
  return { changes, appeared: now.findings.filter((f) => !oldIds.has(id(f))), solved: old.findings.filter((f) => !newIds.has(id(f))).length };
}

function print(report) {
  const { pages, findings, bots, signals, unchecked } = report;
  console.log(`SEO check: ${report.target}  (origin ${report.origin})`);
  console.log(`${pages.length} pages, ${pages.filter((p) => p.noindex).length} noindex`);
  for (const [level, label] of [['error', 'ERRORS'], ['warn', 'WARNINGS'], ['info', 'NOTES']]) {
    const byRule = new Map();
    for (const f of findings.filter((x) => x.level === level)) byRule.set(f.rule, [...(byRule.get(f.rule) || []), f]);
    if (!byRule.size) continue;
    console.log(`\n${label}`);
    for (const [rule, list] of byRule) {
      console.log(`  [${rule}] ${RULES[rule][1]} (${list.length})`);
      for (const f of list.slice(0, 5)) console.log(`      ${f.page}${f.detail ? `  ${f.detail}` : ''}`);
      if (list.length > 5) console.log(`      … ${list.length - 5} more, see --json`);
    }
  }
  console.log('\nCRAWLERS (robots.txt' + (bots.some((b) => b.probe) ? ', answer to user agent' : '') + ')');
  for (const b of bots) console.log(`  ${b.name.padEnd(17)} ${b.purpose.padEnd(11)} ${b.robots}${b.probe ? `  ${b.probe}` : ''}`);
  for (const s of signals) console.log(`  ${s.name} for ${s.agents.join(', ')}: ${s.value}`);
  console.log('\nNOT CHECKED');
  for (const u of unchecked) console.log(`  - ${u}`);
  if (report.baseline) {
    const { changes, appeared, solved } = report.baseline;
    console.log(`\nSINCE THE BASELINE: ${solved} findings solved, ${appeared.length} new`);
    for (const f of appeared.filter((x) => x.level !== 'info').slice(0, 20)) console.log(`  + [${f.rule}] ${f.page}${f.detail ? `  ${f.detail}` : ''}`);
    for (const c of changes.slice(0, 40)) console.log(`  ~ ${c}`);
    if (changes.length > 40) console.log(`  … ${changes.length - 40} more changes, see --json`);
  }
  const n = (l) => findings.filter((f) => f.level === l).length;
  console.log(`\n${n('error')} errors, ${n('warn')} warnings, ${n('info')} notes`);
}

const args = process.argv.slice(2);
const opts = {};
let target;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--origin') opts.origin = args[++i];
  else if (a === '--host') opts.host = args[++i];
  else if (a === '--max') opts.max = Number(args[++i]);
  else if (a === '--ignore') opts.ignore = args[++i].split(',');
  else if (a === '--no-network') opts.network = false;
  else if (a === '--strict') opts.strict = true;
  else if (a === '--json') opts.json = true;
  else if (a === '--baseline') opts.baseline = args[++i];
  else if (a === '-h' || a === '--help') { console.log(USAGE); process.exit(0); }
  else if (a.startsWith('-') || target) { console.error(`Unknown argument: ${a}\n\n${USAGE}`); process.exit(2); }
  else target = a;
}
if (!target) { console.error(USAGE); process.exit(2); }
try {
  if (!/^https?:\/\//i.test(target) && !(await stat(target)).isDirectory()) throw new Error(`${target} is not a folder`);
  const report = await check(target, opts);
  if (!report.pages.length) throw new Error(`no HTML pages found at ${target}`);
  if (opts.baseline) report.baseline = compare(JSON.parse(await readFile(opts.baseline, 'utf8')), report);
  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else print(report);
  process.exitCode = report.findings.some((f) => f.level === 'error' || (opts.strict && f.level === 'warn')) ? 1 : 0;
} catch (e) {
  console.error(`seo-check could not run: ${e.message}`);
  process.exitCode = 2;
}
