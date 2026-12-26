#!/usr/bin/env node
// Measures pages the way PageSpeed Insights does (Lighthouse, mobile and desktop)
// and lists what still costs points. Exit code: 0 target met, 1 below target, 2 could not run.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ensureTools, findChrome, openTarget, parseArgs, slug } from './lib/browser.mjs';

const USAGE = `Usage:
  node pagespeed.mjs <build-folder | url> [--pages /,/pricing/,/blog/post/]

Options:
  --pages <a,b>      Paths to measure, one per page type (default: the given page or /)
  --devices <a,b>    mobile,desktop (default both)
  --runs <n>         Runs per page and device, the median counts (default 3)
  --target <n>       Score every category has to reach (default 100)
  --out <folder>     Save the full Lighthouse reports there
  --psi              Ask Google's PageSpeed Insights API instead of the local Chrome.
                     Public URLs only. Adds real-user data. Needs PAGESPEED_API_KEY;
                     without a key the shared quota is usually used up
  --json             Machine-readable output

Runs one page at a time. Do not run anything heavy next to it, or the scores drop.`;

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const METRICS = {
  'first-contentful-paint': 'FCP', 'largest-contentful-paint': 'LCP', 'total-blocking-time': 'TBT', 'cumulative-layout-shift': 'CLS', 'speed-index': 'SI',
};

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];

function describe(item) {
  if (!item || typeof item !== 'object') return '';
  const node = item.node || item.element;
  const url = item.url || item.source?.url || item.href || item.request?.url || item.sourceLocation?.url;
  if (node?.selector) return `${node.selector}${node.explanation ? `  (${node.explanation.replace(/\s+/g, ' ').slice(0, 160)})` : ''}`;
  if (url) return typeof url === 'string' ? url : '';
  return item.description || item.label || item.reason || '';
}

const details = (audit) => {
  const rows = (list) => (Array.isArray(list) ? list : Object.values(list || {}).filter((i) => i?.value === false)); // checklists are objects
  const flat = (list) => rows(list).flatMap((i) => (i?.items && !i.node ? flat(i.items) : i?.value?.items ? flat(i.value.items) : [i]));
  return [...new Set(flat(audit.details?.items).map(describe).filter(Boolean))].slice(0, 4);
};

function digest(lhr) {
  const scores = {}, problems = [], na = [];
  for (const id of CATEGORIES) {
    const category = lhr.categories[id];
    if (!category || category.score === null) { na.push(id); continue; }
    scores[id] = Math.round(category.score * 100);
    const total = category.auditRefs.reduce((s, r) => s + (['notApplicable', 'manual', 'informative', 'error'].includes(lhr.audits[r.id]?.scoreDisplayMode) ? 0 : r.weight), 0);
    for (const ref of category.auditRefs) {
      const audit = lhr.audits[ref.id];
      if (!audit || audit.score === null || audit.score >= (id === 'performance' && !ref.weight ? 0.9 : 1)) continue;
      const savings = audit.metricSavings || {};
      const gain = Object.entries(savings).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${k === 'CLS' ? v.toFixed(2) : `${Math.round(v)} ms`}`);
      if (id === 'performance' && !ref.weight && !gain.length) continue;
      problems.push({
        category: id, id: ref.id, title: audit.title, value: audit.displayValue || '', gain: gain.join(', '),
        points: ref.weight && total ? Math.round((ref.weight / total) * (1 - audit.score) * 1000) / 10 : 0, where: details(audit),
      });
    }
  }
  const agentic = lhr.categories['agentic-browsing'];
  let agents = null;
  if (agentic) {
    const counted = agentic.auditRefs.map((r) => lhr.audits[r.id]).filter((a) => a && a.score !== null && !['notApplicable', 'informative', 'manual'].includes(a.scoreDisplayMode));
    agents = { passed: counted.filter((a) => a.score >= 0.9).length, total: counted.length, failed: counted.filter((a) => a.score < 0.9).map((a) => a.title) };
  }
  const metrics = Object.fromEntries(Object.entries(METRICS).map(([id, name]) => [name, lhr.audits[id]?.displayValue?.replace(/\u00a0/g, ' ') ?? 'n/a']));
  return { scores, problems: problems.sort((a, b) => b.points - a.points), metrics, server: Math.round(lhr.audits['server-response-time']?.numericValue ?? 0), agents, na, error: lhr.runtimeError?.message };
}

// The page Chrome ended up on, if it is not the one asked for. http, www and a trailing slash are still the same page.
function otherPage(asked, lhr) {
  const final = lhr.finalDisplayedUrl || lhr.finalUrl;
  if (!final) return null;
  const a = new URL(asked), b = new URL(final);
  const key = (u) => u.host.replace(/^www\./, '') + u.pathname.replace(/\/$/, '');
  if (key(a) === key(b)) return null;
  return a.host === b.host ? b.pathname : b.href;
}

async function measureLocal(jobs, runs, onReport) {
  const { load } = ensureTools();
  const chromePath = await findChrome(load);
  const { default: lighthouse, desktopConfig } = await load('lighthouse');
  const { launch } = await load('chrome-launcher');
  for (const job of jobs) {
    const reports = [];
    for (let i = 0; i < runs; i++) {
      const flags = ['--headless=new', '--no-first-run', '--disable-extensions'];
      if (process.getuid?.() === 0) flags.push('--no-sandbox');
      const chrome = await launch({ chromePath, chromeFlags: flags });
      try {
        const result = await lighthouse(job.url, { port: chrome.port, output: 'json', logLevel: 'error' }, job.device === 'desktop' ? desktopConfig : undefined);
        reports.push(result.lhr);
      } finally { await chrome.kill(); }
    }
    await onReport(job, reports);
  }
}

async function measurePsi(jobs, runs, onReport) {
  for (const job of jobs) {
    const reports = [];
    let field = null;
    for (let i = 0; i < runs; i++) {
      const api = new URL(process.env.PSI_API || 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
      api.searchParams.set('url', job.url);
      api.searchParams.set('strategy', job.device);
      for (const c of [...CATEGORIES, 'agentic-browsing']) api.searchParams.append('category', c.toUpperCase().replace('-', '_'));
      const headers = process.env.PAGESPEED_API_KEY ? { 'x-goog-api-key': process.env.PAGESPEED_API_KEY } : {};
      const res = await fetch(api, { headers, signal: AbortSignal.timeout(180000) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`PageSpeed Insights answered ${res.status}: ${data.error?.message || 'no details'}`);
      reports.push(data.lighthouseResult);
      field = data.loadingExperience?.metrics && !data.loadingExperience.origin_fallback ? data.loadingExperience : field;
      if (i + 1 < runs) await new Promise((r) => setTimeout(r, 31000)); // the API repeats a cached result within about 30 s
    }
    await onReport(job, reports, field);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2), { pages: '', devices: '', runs: '', target: '', out: '', psi: true, json: true, help: true });
  if (opts.help || opts._.length !== 1) { console.log(USAGE); process.exitCode = opts.help ? 0 : 2; return; }
  const runs = Number(opts.runs || 3), goal = Number(opts.target || 100);
  if (!(runs >= 1) || !(goal >= 0 && goal <= 100)) throw new Error('--runs or --target is not a valid number');
  if (opts.psi && !/^https?:\/\//.test(opts._[0])) throw new Error('--psi needs a public URL');
  const site = await openTarget(opts._[0]);
  const results = [];
  try {
    const pages = opts.pages ? opts.pages.split(',') : [site.first];
    const devices = (opts.devices || 'mobile,desktop').split(',');
    if (devices.some((d) => !['mobile', 'desktop'].includes(d))) throw new Error('--devices knows mobile and desktop');
    const jobs = pages.flatMap((path) => devices.map((device) => ({ path, device, url: new URL(path, site.base).href })));
    if (opts.out) await mkdir(opts.out, { recursive: true });
    await (opts.psi ? measurePsi : measureLocal)(jobs, runs, async (job, reports, field) => {
      const good = reports.filter((r) => !r.runtimeError);
      if (!good.length) { results.push({ ...job, error: reports[0].runtimeError.message }); return; }
      const perf = (r) => r.categories.performance?.score ?? 0;
      const mid = good.find((r) => perf(r) === median(good.map(perf)));
      const result = { ...job, runs: good.length, spread: good.map((r) => Math.round(perf(r) * 100)).sort((a, b) => a - b), ...digest(mid) };
      const landed = otherPage(job.url, mid);
      if (landed) result.landedOn = landed;
      if (field) result.field = Object.fromEntries(Object.entries(field.metrics).map(([k, v]) => [k, `${v.percentile} ${v.category}`]));
      results.push(result);
      if (opts.out) await writeFile(join(opts.out, `${slug(job.path)}.${job.device}.json`), JSON.stringify(mid));
      if (!opts.json) console.error(`measured ${job.path} ${job.device}`);
    });
  } finally { site.close(); }

  const below = results.filter((r) => r.error || Object.values(r.scores).some((s) => s < goal));
  process.exitCode = below.length ? 1 : 0;
  if (opts.json) { console.log(JSON.stringify({ target: goal, source: opts.psi ? 'PageSpeed Insights' : 'local Lighthouse', results }, null, 2)); return; }

  const label = (r) => (r.landedOn ? `${r.path} → ${r.landedOn}` : r.path);
  const width = Math.max(4, ...results.map((r) => label(r).length));
  const moved = new Map(results.filter((r) => r.landedOn).map((r) => [label(r), r]));
  if (moved.size) {
    console.log('\nWARNING: ANOTHER PAGE WAS MEASURED');
    for (const [name, r] of moved) console.log(`  - ${name}: the values belong to ${r.landedOn}, not to ${r.path}`);
    console.log('  A redirect sent the browser there. If it depends on the browser language, set it and measure again,\n  on Linux for example: LANGUAGE=de LANG=de_CH.UTF-8 node pagespeed.mjs …  The redirect itself is a finding too.');
  }
  console.log(`\n${opts.psi ? 'PageSpeed Insights' : 'Local Lighthouse'}, median of ${runs}, target ${goal}\n`);
  console.log(`${'Page'.padEnd(width)}  Device   Perf  A11y  Best  SEO   Agents  LCP      TBT      CLS    Runs`);
  for (const r of results) {
    if (r.error) { console.log(`${label(r).padEnd(width)}  ${r.device.padEnd(7)}  failed: ${r.error}`); continue; }
    const cell = (id) => String(r.scores[id] ?? 'n/a').padEnd(6);
    console.log(`${label(r).padEnd(width)}  ${r.device.padEnd(7)}  ${CATEGORIES.map(cell).join('')}${(r.agents ? `${r.agents.passed}/${r.agents.total}` : 'n/a').padEnd(8)}${r.metrics.LCP.padEnd(9)}${r.metrics.TBT.padEnd(9)}${r.metrics.CLS.padEnd(7)}${r.spread.join(' ')}`);
  }
  const merged = new Map();
  for (const r of results) for (const p of r.problems || []) {
    const entry = merged.get(`${p.category}/${p.id}`) || { ...p, on: [], where: new Set() };
    entry.on.push(`${label(r)} ${r.device}`);
    entry.points = Math.max(entry.points, p.points);
    p.where.forEach((w) => entry.where.add(w));
    merged.set(`${p.category}/${p.id}`, entry);
  }
  if (merged.size) console.log('\nWHAT STILL COSTS POINTS');
  for (const p of [...merged.values()].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || b.points - a.points)) {
    console.log(`  [${p.category}/${p.id}] ${p.title}${p.value ? `, ${p.value}` : ''}${p.points ? `, up to ${p.points} points` : ''}${p.gain ? `, could save ${p.gain}` : ''}`);
    console.log(`      on ${p.on.slice(0, 4).join(', ')}${p.on.length > 4 ? ` +${p.on.length - 4}` : ''}`);
    for (const w of [...p.where].slice(0, 5)) console.log(`      - ${w}`);
  }
  const slow = results.filter((r) => r.server > 600);
  if (slow.length) {
    console.log('\nSLOW SERVER (the page cannot start before the first answer; recommended: below 600 ms)');
    for (const r of slow) console.log(`  - ${r.path} ${r.device}: ${r.server} ms`);
  }
  const agentFails = new Set(results.flatMap((r) => r.agents?.failed || []));
  if (agentFails.size) { console.log('\nAGENTIC BROWSING (pass count, no score)'); for (const t of agentFails) console.log(`  - ${t}`); }
  for (const r of results.filter((x) => x.field)) console.log(`\nREAL USERS ${r.path} ${r.device}: ${Object.entries(r.field).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(below.length ? `\n${below.length} of ${results.length} measurements below ${goal}` : `\nAll ${results.length} measurements at ${goal}${goal < 100 ? ' or better' : ''}`);
}

main().catch((e) => { console.error(`pagespeed could not run: ${e.message}`); process.exitCode = 2; });
