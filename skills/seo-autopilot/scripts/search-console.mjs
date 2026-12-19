#!/usr/bin/env node
// Google Search Console without clicking: submit the sitemap, see what is indexed, read the queries.
// Needs a service account that the user has added to the property (references/user-steps.md, step A2).

import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const USAGE = `Usage:
  node search-console.mjs sites
  node search-console.mjs submit-sitemap <property> <sitemap-url>
  node search-console.mjs indexed <property> <sitemap-url | url ...> [--max 50]
  node search-console.mjs queries <property> [--days 28] [--by query|page|country|device] [--brand name]

<property> is sc-domain:example.com or https://example.com/
The key file is read from GOOGLE_APPLICATION_CREDENTIALS. Keep it outside the repository.
Add --json for machine-readable output.`;

const API = process.env.GSC_API || 'https://searchconsole.googleapis.com';

async function token() {
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!file) throw new Error('GOOGLE_APPLICATION_CREDENTIALS is not set');
  const key = JSON.parse(await readFile(file, 'utf8'));
  if (key.type !== 'service_account') throw new Error('the key file is not a service account key');
  const now = Math.floor(Date.now() / 1000);
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const aud = process.env.GSC_API ? `${API}/token` : 'https://oauth2.googleapis.com/token';
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/webmasters', aud, iat: now, exp: now + 3600 })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const res = await fetch(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`sign-in failed: ${data.error_description || data.error || res.status}`);
  return { bearer: data.access_token, email: key.client_email };
}

async function main() {
  const argv = process.argv.slice(2), opts = {}, args = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') opts.json = true;
    else if (/^--(max|days|by|brand)$/.test(argv[i])) opts[argv[i].slice(2)] = argv[++i];
    else if (argv[i].startsWith('--')) { console.log(USAGE); process.exitCode = argv[i] === '--help' ? 0 : 2; return; }
    else args.push(argv[i]);
  }
  const [command, property, ...rest] = args;
  const needs = { sites: 0, 'submit-sitemap': 2, indexed: 2, queries: 1 }[command];
  if (needs === undefined || args.length - 1 < needs) { console.log(USAGE); process.exitCode = 2; return; }
  const { bearer, email } = await token();
  const call = async (method, path, body) => {
    const res = await fetch(API + path, { method, headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    const text = await res.text();
    if (res.ok) return text ? JSON.parse(text) : {};
    let message = text.slice(0, 200);
    try { message = JSON.parse(text).error.message; } catch { /* keep the raw text */ }
    throw new Error(res.status === 403 ? `no access to ${property}. Add ${email} as a user of this property (${message})` : `${res.status} ${message}`);
  };
  const site = encodeURIComponent(property ?? '');
  const show = (data, text) => console.log(opts.json ? JSON.stringify(data, null, 2) : text);

  if (command === 'sites') {
    const list = (await call('GET', '/webmasters/v3/sites')).siteEntry || [];
    show(list, list.map((s) => `${s.siteUrl}  ${s.permissionLevel}`).join('\n') || `no property shared with ${email}`);
  }
  if (command === 'submit-sitemap') {
    const path = `/webmasters/v3/sites/${site}/sitemaps/${encodeURIComponent(rest[0])}`;
    await call('PUT', path);
    const state = await call('GET', path);
    show(state, `submitted ${rest[0]}, last read by Google: ${state.lastDownloaded || 'not yet'}, errors ${state.errors ?? 0}, warnings ${state.warnings ?? 0}`);
  }
  if (command === 'indexed') {
    let urls = rest;
    if (rest.length === 1 && /\.xml$/.test(rest[0])) {
      const read = async (url, depth = 0) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${url} answers with ${res.status}`);
        const locs = [...(await res.text()).matchAll(/<loc>\s*([^<\s]+)/g)].map((m) => m[1].replaceAll('&amp;', '&'));
        return depth < 2 && locs.length && locs.every((l) => /\.xml$/.test(l)) ? (await Promise.all(locs.map((l) => read(l, depth + 1)))).flat() : locs;
      };
      urls = await read(rest[0]);
    }
    const limit = Number(opts.max || 50), rows = [];
    for (const url of urls.slice(0, limit)) {
      const { inspectionResult } = await call('POST', '/v1/urlInspection/index:inspect', { inspectionUrl: url, siteUrl: property });
      const r = inspectionResult?.indexStatusResult || {};
      rows.push({ url, indexed: r.verdict === 'PASS', state: r.coverageState || 'unknown', lastCrawl: r.lastCrawlTime || null, googleCanonical: r.googleCanonical || null, userCanonical: r.userCanonical || null });
    }
    const lines = rows.map((r) => `${r.indexed ? 'indexed    ' : 'NOT indexed'}  ${r.url}  ${r.state}${r.googleCanonical && r.userCanonical && r.googleCanonical !== r.userCanonical ? `  (Google chose ${r.googleCanonical})` : ''}`);
    show(rows, `${lines.join('\n')}\n\n${rows.filter((r) => r.indexed).length} of ${rows.length} checked pages indexed${urls.length > limit ? `, ${urls.length - limit} not checked (--max)` : ''}`);
  }
  if (command === 'queries') {
    const days = Number(opts.days || 28), day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
    const { rows = [] } = await call('POST', `/webmasters/v3/sites/${site}/searchAnalytics/query`, { startDate: day(days + 2), endDate: day(3), dimensions: [opts.by || 'query'], rowLimit: 1000 });
    const list = rows.filter((r) => !opts.brand || !r.keys[0].toLowerCase().includes(opts.brand.toLowerCase()));
    const cell = (v, n) => String(v).padStart(n);
    show(list, list.length ? ['clicks  impressions    ctr  position', ...list.slice(0, 50).map((r) => `${cell(r.clicks, 6)}  ${cell(r.impressions, 11)}  ${cell(`${(r.ctr * 100).toFixed(1)}%`, 5)}  ${cell(r.position.toFixed(1), 8)}  ${r.keys[0]}`)].join('\n') : 'no data yet for this period');
  }
}

main().catch((e) => { console.error(`search-console: ${e.message}`); process.exitCode = 2; });
