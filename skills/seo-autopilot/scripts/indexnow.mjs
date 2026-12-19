#!/usr/bin/env node
// Reports new and changed URLs to the search engines behind IndexNow (Bing, Yandex, Naver and others, not Google).

import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const USAGE = `Usage:
  node indexnow.mjs key <public-folder>                     create the key file once
  node indexnow.mjs send <key> <url ...> [--yes]            report single URLs
  node indexnow.mjs send <key> <sitemap-url> --since <YYYY-MM-DD> [--yes]

Without --yes it only shows what would be sent.`;

async function main() {
  const argv = process.argv.slice(2);
  const yes = argv.includes('--yes'), at = argv.indexOf('--since');
  const since = at >= 0 ? argv.splice(at, 2)[1] : null;
  const [command, first, ...rest] = argv.filter((a) => a !== '--yes');
  if (command === 'key' && first) {
    const key = randomBytes(16).toString('hex');
    await writeFile(join(first, `${key}.txt`), key, { flag: 'wx' });
    console.log(`${key}\nwritten to ${join(first, `${key}.txt`)}; it must be reachable at https://<your domain>/${key}.txt`);
    return;
  }
  if (command !== 'send' || !first || !rest.length) { console.log(USAGE); process.exitCode = 2; return; }
  let urls = rest;
  if (rest.length === 1 && /\.xml$/.test(rest[0])) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(since || '')) throw new Error('a sitemap needs --since <YYYY-MM-DD>, so that only changed pages are reported');
    const res = await fetch(rest[0]);
    if (!res.ok) throw new Error(`${rest[0]} answers with ${res.status}`);
    const blocks = (await res.text()).match(/<url[\s>][\s\S]*?<\/url>/g) || [];
    urls = blocks.filter((b) => (/<lastmod>\s*([^<\s]+)/.exec(b)?.[1] || '') >= since).map((b) => /<loc>\s*([^<\s]+)/.exec(b)[1].replaceAll('&amp;', '&'));
  }
  if (!urls.length) { console.log('nothing to report'); return; }
  const origin = new URL(urls[0]).origin;
  if (urls.some((u) => new URL(u).origin !== origin)) throw new Error('all URLs must be on one host');
  const keyLocation = `${origin}/${first}.txt`;
  console.log(`${urls.length} URLs:\n${urls.slice(0, 20).map((u) => `  ${u}`).join('\n')}${urls.length > 20 ? '\n  …' : ''}`);
  if (!yes) { console.log('not sent, add --yes to send'); return; }
  const check = await fetch(keyLocation);
  if (!check.ok || (await check.text()).trim() !== first) throw new Error(`${keyLocation} does not contain the key, publish it first`);
  const res = await fetch(process.env.INDEXNOW_API || 'https://api.indexnow.org/indexnow', {
    method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(origin).host, key: first, keyLocation, urlList: urls.slice(0, 10000) }),
  });
  if (![200, 202].includes(res.status)) throw new Error(`answered ${res.status} ${(await res.text()).slice(0, 200)}`);
  console.log(`sent, answer ${res.status}`);
}

main().catch((e) => { console.error(`indexnow: ${e.message}`); process.exitCode = 2; });
