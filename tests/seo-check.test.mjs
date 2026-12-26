import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fixture, run, serve } from './helpers.mjs';

const rules = (out) => new Set(JSON.parse(out).findings.map((f) => f.rule));

test('finds every seeded defect in a build folder', async () => {
  const { code, out } = await run('seo-check', [fixture('broken'), '--json']);
  assert.equal(code, 1);
  const found = rules(out);
  const expected = `title-missing title-duplicate description-missing description-duplicate description-length h1-missing h1-multiple
    heading-skip canonical-missing canonical-relative canonical-target dev-url og-missing og-image thin-html placeholder jsonld-invalid
    jsonld-rating jsonld-price img-alt img-size img-broken link-broken link-anchor link-redirect link-form orphan hreflang-code
    hreflang-return hreflang-default hreflang-lang robots-sitemap robots-noindex sitemap-foreign sitemap-bad-url sitemap-gap
    sitemap-noise notfound-page`.split(/\s+/);
  assert.deepEqual(expected.filter((r) => !found.has(r)), []);
});

test('reports nothing on a clean site, with hreflang only in the sitemap', async () => {
  const { code, out } = await run('seo-check', [fixture('clean'), '--json']);
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(out).findings, []);
});

const site = (root, host) => serve((req) => {
  if (host && req.headers.host !== host) return { status: 404 };
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/old/') return { status: 302, headers: { location: '/de/' } };
  let file = join(root, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) return { type: 'text/html', body: '<title>App</title>' };
  return { type: file.endsWith('.html') ? 'text/html' : file.endsWith('.xml') ? 'application/xml' : 'text/plain', body: readFileSync(file) };
});

test('finds soft 404 and duplicate addresses on a running site', async () => {
  const server = await site(fixture('broken'));
  try {
    const { out } = await run('seo-check', [server.base, '--origin', 'https://acme.test', '--json']);
    const found = rules(out);
    for (const rule of ['soft-404', 'slash-duplicate', 'link-redirect', 'hreflang-return']) assert.ok(found.has(rule), rule);
  } finally { server.close(); }
});

test('--host reaches a server that picks the site by name', async () => {
  const server = await site(fixture('clean'), 'acme.test');
  try {
    assert.equal((await run('seo-check', [server.base])).code, 2);
    const { out } = await run('seo-check', [server.base, '--origin', 'https://acme.test', '--host', 'acme.test', '--json']);
    assert.equal(JSON.parse(out).pages.length, 2);
  } finally { server.close(); }
});

test('--baseline shows what changed since an earlier run', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'seo-'));
  const baseline = join(dir, 'before.json');
  const old = JSON.parse((await run('seo-check', [fixture('clean'), '--json'])).out);
  old.pages[0].title = 'Old title';
  old.pages.push({ ...old.pages[0], path: '/removed/' });
  await writeFile(baseline, JSON.stringify(old));
  const { out } = await run('seo-check', [fixture('clean'), '--baseline', baseline]);
  assert.match(out, /page gone: \/removed\//);
  assert.match(out, /title: "Old title" → /);
});

test('finds unfilled fields in brackets, but not ordinary brackets', async () => {
  const page = async (text) => {
    const server = await serve((req) => (new URL(req.url, 'http://x').pathname === '/' ? { type: 'text/html', body: `<!doctype html><html lang="de"><title>Impressum</title><h1>Impressum</h1><p>${text}</p></html>` } : { status: 404 }));
    try { return JSON.parse((await run('seo-check', [server.base, '--json'])).out).findings.filter((f) => f.rule === 'placeholder'); } finally { server.close(); }
  };
  for (const text of ['[PLATZHALTER Firma / Inhaber]', '[PLATZHALTER, falls vorhanden]', '[FIRMA]', '[FIRMA / RECHTSFORM]', '[Strasse Nr.]', '[Straße]', '[PLZ Ort]', '[E-Mail]', '[Telefon]', '[UID-Nummer, falls vorhanden]', '[Company name]', '[your company name]']) {
    assert.equal((await page(text)).length, 1, text);
  }
  for (const text of ['siehe [1] und [Anm. 2]', '[email protected]', '[email&nbsp;protected]', 'Er sagte: «[…] die Firma»', '[Update]', 'Array[index]', '[Firmament]', '[Streetart]']) {
    assert.deepEqual(await page(text), [], text);
  }
  assert.match((await page('[FIRMA], [PLZ Ort], [FIRMA]'))[0].detail, /^3× "\[FIRMA\]", "\[PLZ Ort\]"$/);
});

test('robots.txt: a named group replaces the rules under *', async () => {
  const bots = JSON.parse((await run('seo-check', [fixture('broken'), '--json'])).out).bots;
  assert.equal(bots.find((b) => b.name === 'GPTBot').robots, 'blocked');
  assert.equal(bots.find((b) => b.name === 'Googlebot').robots, 'allowed');
});

const withRobots = async (robots) => {
  const server = await serve((req) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/robots.txt') return { type: 'text/plain', body: robots };
    if (path === '/') return { type: 'text/html', body: readFileSync(join(fixture('clean'), 'index.html')) };
    return { status: 404 };
  });
  try {
    const args = [server.base, '--origin', 'https://acme.test'];
    const report = JSON.parse((await run('seo-check', [...args, '--json'])).out);
    return { ...report, text: (await run('seo-check', args)).out, find: (rule) => report.findings.filter((f) => f.rule === rule) };
  } finally { server.close(); }
};
const MANAGED = `# BEGIN Cloudflare Managed content
User-Agent: *
Content-signal: search=yes, ai-train=no, use=reference
Allow: /

User-agent: ClaudeBot
Disallow: /

User-agent: GPTBot
Disallow: /
# END Cloudflare Managed Content
`;

test('Cloudflare block in robots.txt is named as the cause', async () => {
  const { find, text } = await withRobots(`${MANAGED}\nUser-agent: *\nDisallow: /lp\n`);
  assert.equal(find('robots-cloudflare').length, 1);
  assert.match(find('robots-cloudflare')[0].detail, /GPTBot \(training\), ClaudeBot \(training\); the site's own rules allow them/);
  assert.equal(find('ai-signal').length, 0);
  assert.match(text, /Content-signal for \*: search=yes, ai-train=no/);
});

test('Cloudflare block that matches the own rules is not called a surprise', async () => {
  const { find } = await withRobots(`${MANAGED}\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\n`);
  assert.doesNotMatch(find('robots-cloudflare')[0].detail, /own rules/);
});

test('own rules without a Cloudflare block, or a block without a ban, are not reported', async () => {
  for (const robots of ['User-agent: GPTBot\nDisallow: /\n', '# BEGIN Cloudflare Managed content\nUser-agent: *\nAllow: /\n# END Cloudflare Managed Content\n']) {
    assert.equal((await withRobots(robots)).find('robots-cloudflare').length, 0);
  }
});

test('usage preferences: only a refusal of search or answers is a warning', async () => {
  const refused = await withRobots('User-agent: *\nContent-Signal: search=yes, ai-input=no, ai-train=no\nAllow: /\n');
  assert.deepEqual(refused.find('ai-signal').map((f) => f.detail), ['Content-Signal: ai-input=no (for *)']);
  const training = await withRobots('User-agent: *\nContent-Usage: train-ai=n\nAllow: /\n');
  assert.equal(training.find('ai-signal').length, 0);
  assert.equal(training.signals[0].value, 'train-ai=n');
});

test('every reference named in SKILL.md exists', async () => {
  const root = new URL('../skills/seo-autopilot/', import.meta.url);
  const skill = await readFile(new URL('SKILL.md', root), 'utf8');
  for (const [, path] of skill.matchAll(/`(?:<skill>\/)?((?:references|assets|scripts)\/[\w./-]+\.\w+)/g)) assert.ok(existsSync(new URL(path, root)), path);
  assert.ok(/description: "(.*)"/.exec(skill)[1].length <= 1024);
});
