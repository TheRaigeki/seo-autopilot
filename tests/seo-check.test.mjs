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

test('robots.txt: a named group replaces the rules under *', async () => {
  const bots = JSON.parse((await run('seo-check', [fixture('broken'), '--json'])).out).bots;
  assert.equal(bots.find((b) => b.name === 'GPTBot').robots, 'blocked');
  assert.equal(bots.find((b) => b.name === 'Googlebot').robots, 'allowed');
});

test('every reference named in SKILL.md exists', async () => {
  const root = new URL('../skills/seo-autopilot/', import.meta.url);
  const skill = await readFile(new URL('SKILL.md', root), 'utf8');
  for (const [, path] of skill.matchAll(/`(?:<skill>\/)?((?:references|assets|scripts)\/[\w./-]+\.\w+)/g)) assert.ok(existsSync(new URL(path, root)), path);
  assert.ok(/description: "(.*)"/.exec(skill)[1].length <= 1024);
});
