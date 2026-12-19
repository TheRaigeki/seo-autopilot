import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { run, serve } from './helpers.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

async function google(handler) {
  const dir = await mkdtemp(join(tmpdir(), 'gsc-'));
  const keyFile = join(dir, 'key.json');
  await writeFile(keyFile, JSON.stringify({ type: 'service_account', client_email: 'bot@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
  const server = await serve((req, body) => {
    if (req.url !== '/token') return req.headers.authorization === 'Bearer t0ken' ? handler(req, body) : { status: 401 };
    const [head, claims, signature] = new URLSearchParams(body).get('assertion').split('.');
    const valid = createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, signature, 'base64url');
    return valid ? { body: { access_token: 't0ken' } } : { status: 400, body: { error: 'bad signature' } };
  });
  return { ...server, env: { GOOGLE_APPLICATION_CREDENTIALS: keyFile, GSC_API: server.base } };
}

test('submits a sitemap and reports its state', async () => {
  const api = await google((req) => (req.method === 'PUT' ? { body: '' } : { body: { errors: '0', warnings: '1' } }));
  const { code, out } = await run('search-console', ['submit-sitemap', 'sc-domain:acme.test', 'https://acme.test/sitemap.xml'], api.env);
  api.close();
  assert.equal(code, 0);
  assert.match(out, /warnings 1/);
  assert.ok(api.seen.some((r) => r.method === 'PUT' && r.url === '/webmasters/v3/sites/sc-domain%3Aacme.test/sitemaps/https%3A%2F%2Facme.test%2Fsitemap.xml'));
});

test('lists indexed and missing pages', async () => {
  const api = await google((req, body) => {
    const ok = JSON.parse(body).inspectionUrl.endsWith('/a/');
    return { body: { inspectionResult: { indexStatusResult: { verdict: ok ? 'PASS' : 'NEUTRAL', coverageState: ok ? 'Submitted and indexed' : 'Discovered - currently not indexed' } } } };
  });
  const { out } = await run('search-console', ['indexed', 'sc-domain:acme.test', 'https://acme.test/a/', 'https://acme.test/b/'], api.env);
  api.close();
  assert.match(out, /NOT indexed {2}https:\/\/acme\.test\/b\//);
  assert.match(out, /1 of 2 checked pages indexed/);
});

test('names the account to add when access is missing', async () => {
  const api = await google(() => ({ status: 403, body: { error: { message: 'forbidden' } } }));
  const { code, err } = await run('search-console', ['queries', 'sc-domain:acme.test'], api.env);
  api.close();
  assert.equal(code, 2);
  assert.match(err, /Add bot@p\.iam\.gserviceaccount\.com/);
});

test('IndexNow sends nothing without --yes, and only changed pages with it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'inow-'));
  const key = (await run('indexnow', ['key', dir])).out.split('\n')[0];
  assert.deepEqual(await readdir(dir), [`${key}.txt`]);
  let base;
  const server = await serve((req) => {
    if (req.url === '/sitemap.xml') return { type: 'application/xml', body: `<urlset><url><loc>${base}/new/</loc><lastmod>2026-03-05</lastmod></url><url><loc>${base}/old/</loc><lastmod>2026-01-01</lastmod></url></urlset>` };
    if (req.url === `/${key}.txt`) return { type: 'text/plain', body: key };
    if (req.url === '/indexnow') return { status: 202 };
  });
  base = server.base;
  const args = ['send', key, `${base}/sitemap.xml`, '--since', '2026-03-01'];
  const dry = await run('indexnow', args, { INDEXNOW_API: `${base}/indexnow` });
  assert.match(dry.out, /not sent/);
  assert.ok(!server.seen.some((r) => r.method === 'POST'));
  const real = await run('indexnow', [...args, '--yes'], { INDEXNOW_API: `${base}/indexnow` });
  server.close();
  assert.equal(real.code, 0, real.err);
  assert.deepEqual(JSON.parse(server.seen.find((r) => r.method === 'POST').body).urlList, [`${base}/new/`]);
});
