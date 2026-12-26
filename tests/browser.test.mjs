import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fixture, run, serve } from './helpers.mjs';

const example = new URL('../skills/seo-autopilot/assets/report-pdf.example.json', import.meta.url);

// One after the other: both start Chrome, and the first use installs Lighthouse.
test('real browser', async (t) => {
  await t.test('Lighthouse scores a build folder in all categories', async () => {
    const { out, err } = await run('pagespeed', [fixture('broken'), '--runs', '1', '--devices', 'mobile', '--json']);
    assert.ok(out, err);
    const [result] = JSON.parse(out).results;
    assert.deepEqual(Object.keys(result.scores), ['performance', 'accessibility', 'best-practices', 'seo']);
    assert.ok(result.problems.some((p) => p.id === 'meta-description'));
    assert.ok(result.problems.some((p) => p.id === 'image-alt' && p.where.length));
  });

  await t.test('PDF report: all measures, client data and no script from the content', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'report-'));
    const data = JSON.parse(await readFile(example, 'utf8'));
    data.measures[0].title = '<script>document.title="x"</script> & **bold** `code`';
    await writeFile(join(dir, 'report.json'), JSON.stringify(data));
    const { code, err } = await run('report-pdf', [join(dir, 'report.json'), '--out', join(dir, 'new', 'report.pdf'), '--html', join(dir, 'report.html')]);
    assert.equal(code, 0, err);
    const pdf = await readFile(join(dir, 'new', 'report.pdf'));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    const html = await readFile(join(dir, 'report.html'), 'utf8');
    assert.doesNotMatch(html, /<script/);
    assert.match(html, /&#60;script&#62;.*<strong>bold<\/strong> <code>code<\/code>/);
    assert.equal(html.match(/<article class="measure"/g).length, data.measures.length);
  });

  await t.test('visual guard: same site is the same, a changed one is not', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'visual-'));
    await cp(fixture('clean'), join(dir, 'site'), { recursive: true });
    const shot = async (name) => { const r = await run('visual-diff', ['capture', join(dir, 'site'), '--out', join(dir, name)]); assert.equal(r.code ?? 0, 0, r.err); };
    await shot('one');
    await shot('two');
    const same = await run('visual-diff', ['compare', join(dir, 'one'), join(dir, 'two')]);
    assert.equal(same.code, 0, same.out);
    const page = join(dir, 'site', 'index.html');
    await writeFile(page, (await readFile(page, 'utf8')).replace('<a href="/de/">Other language</a>', '').replace('</body>', '<script>boom()</script></body>'));
    await shot('three');
    const changed = await run('visual-diff', ['compare', join(dir, 'one'), join(dir, 'three')]);
    assert.equal(changed.code, 1);
    assert.match(changed.out, /gone: a "Other language" → \/de\//);
    assert.match(changed.out, /new error: script error: boom is not defined/);
  });

  await t.test('visual guard: checks what happens after a click', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'states-'));
    await writeFile(join(dir, 'states.json'), JSON.stringify([{ page: '/', name: 'total', do: [['fill', 'input', '3'], ['click', 'button']] }]));
    const build = async (factor) => writeFile(join(dir, 'site', 'index.html'), `<!doctype html><html lang="en"><title>Shop</title><input value="1" aria-label="Amount"><button onclick="this.nextElementSibling.textContent='Total '+document.querySelector('input').value*${factor}">Go</button><output></output></html>`);
    await cp(fixture('clean'), join(dir, 'site'), { recursive: true });
    for (const [name, factor] of [['one', 10], ['two', 99]]) {
      await build(factor);
      const shot = await run('visual-diff', ['capture', join(dir, 'site'), '--states', join(dir, 'states.json'), '--out', join(dir, name)]);
      assert.equal(shot.code, 0, shot.err);
    }
    const { out } = await run('visual-diff', ['compare', join(dir, 'one'), join(dir, 'two')]);
    assert.match(out, /same {5}\/ mobile\n/);
    assert.match(out, /CHANGED {2}\/ mobile \(total\)[\s\S]*text gone: ".*Total 30"[\s\S]*text new: ".*Total 297"/);
  });
});

test('PDF report: refuses incomplete or impossible content', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'report-bad-'));
  const data = JSON.parse(await readFile(example, 'utf8'));
  data.measures[1].no = 1;
  data.measures[1].priority = 'urgent';
  data.pagespeed.rows[0].scores = [101, 90, 90, 90];
  data.next = ['TODO'];
  delete data.date;
  await writeFile(join(dir, 'report.json'), JSON.stringify(data));
  const { code, err } = await run('report-pdf', [join(dir, 'report.json'), '--out', join(dir, 'report.pdf')]);
  assert.equal(code, 2);
  for (const part of [/date must be text/, /measures\[1\]\.no/, /measures\[1\]\.priority/, /rows\[0\]\.scores/, /unfinished text: TODO/]) assert.match(err, part);
});

test('PageSpeed Insights: reads scores and real-user data, explains a used-up quota', async () => {
  const lighthouseResult = { categories: { performance: { score: 0.99, auditRefs: [{ id: 'largest-contentful-paint', weight: 25 }, { id: 'document-latency-insight', weight: 0 }] }, accessibility: { score: 1, auditRefs: [] }, 'best-practices': { score: 1, auditRefs: [] }, seo: { score: 1, auditRefs: [] } }, audits: { 'largest-contentful-paint': { score: 0.96, title: 'Largest Contentful Paint', displayValue: '1.8 s' }, 'server-response-time': { score: 0, numericValue: 1400 }, 'document-latency-insight': { score: 0, title: 'Document request latency', metricSavings: { LCP: 800 }, details: { items: { a: { label: 'Server responds slowly', value: false }, b: { label: 'Uses compression', value: true } } } } } };
  const api = await serve((req) => (req.headers['x-goog-api-key'] === 'k'
    ? { body: { lighthouseResult, loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 1900, category: 'FAST' } } } } }
    : { status: 429, body: { error: { message: 'Quota exceeded' } } }));
  const args = ['https://acme.test/', '--psi', '--runs', '1', '--devices', 'mobile'];
  const good = await run('pagespeed', args, { PSI_API: api.base, PAGESPEED_API_KEY: 'k' });
  const blocked = await run('pagespeed', args, { PSI_API: api.base, PAGESPEED_API_KEY: '' });
  api.close();
  assert.equal(good.code, 1);
  assert.match(good.out, /target 100/);
  assert.match(good.out, /largest-contentful-paint\] .*up to 4 points/);
  assert.match(good.out, /- Server responds slowly/);
  assert.doesNotMatch(good.out, /Uses compression/);
  assert.match(good.out, /SLOW SERVER[\s\S]*\/ mobile: 1400 ms/);
  assert.match(good.out, /REAL USERS .*LARGEST_CONTENTFUL_PAINT_MS 1900 FAST/);
  assert.equal(blocked.code, 2);
  assert.match(blocked.err, /429: Quota exceeded/);
});

test('PageSpeed says so when a redirect led to another page', async () => {
  const score = { score: 1, auditRefs: [] };
  const categories = { performance: score, accessibility: score, 'best-practices': score, seo: score };
  const measure = async (finalDisplayedUrl) => {
    const api = await serve(() => ({ body: { lighthouseResult: { finalDisplayedUrl, categories, audits: {} } } }));
    try { return (await run('pagespeed', ['https://acme.test/', '--psi', '--runs', '1', '--devices', 'mobile'], { PSI_API: api.base })).out; } finally { api.close(); }
  };
  const moved = await measure('https://acme.test/en/');
  assert.match(moved, /ANOTHER PAGE WAS MEASURED/);
  assert.match(moved, /\/ → \/en\/ +mobile/);
  assert.doesNotMatch(await measure('https://www.acme.test/#top'), /ANOTHER PAGE/);
});
