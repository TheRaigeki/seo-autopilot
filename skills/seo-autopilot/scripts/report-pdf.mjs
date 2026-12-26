#!/usr/bin/env node
// Turns the content of an SEO report into a designed PDF for clients.
// The layout is fixed, so every report looks the same. Exit code: 0 written, 2 could not run.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { ensureTools, findChrome, parseArgs } from './lib/browser.mjs';

const USAGE = `Usage:
  node report-pdf.mjs <report.json> --out <file.pdf> [--format A4|Letter] [--html <file.html>]

report.json (assets/report-pdf.example.json shows every field). Required:
  site, date, lang, summary [text], measures [{ no, priority, title, finding, action }]
Optional: title, client, from { name, logo, color, contact [text] }, top [{ title, why }], strengths [text],
  pagespeed { rows [{ page, device, scores [performance, accessibility, best practices, seo] }], note },
  sections [{ title, text [text], points [text], table { head, rows }, after [text] }], measuresNote,
  roadmap [{ title, when, items [text] }], next [text], method [text], limits [text], labels {}
A measure may also have benefit, effort and who. priority: critical, high, medium or low.
from.logo is a file next to the JSON (svg, png, jpg, webp). Text may use **bold**, \`code\` and [links](https://…).
Labels exist in English and German. For other languages, translate them in "labels".`;

const LABELS = {
  en: {
    title: 'SEO and AI visibility report', for: 'Prepared for', by: 'Prepared by', date: 'Date', contents: 'Contents', summary: 'Summary', top: 'What matters most',
    strengths: 'What already works', pagespeed: 'Speed and quality', page: 'Page', device: 'Device', mobile: 'Mobile', desktop: 'Desktop',
    scores: ['Performance', 'Accessibility', 'Best Practices', 'SEO'], scale: 'Google Lighthouse, 0 to 100. Good from 90, needs work from 50 to 89, poor below 50. A laboratory value, not a ranking.',
    measures: 'Recommended measures', critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', finding: 'Finding', action: 'Measure', benefit: 'Benefit', effort: 'Effort (estimate)', who: 'Who',
    roadmap: 'Roadmap', next: 'Next steps', method: 'How we checked', limits: 'What this report does not cover', count: 'Measures by priority',
  },
  de: {
    title: 'Report zu SEO und KI\u2011Sichtbarkeit', for: 'Erstellt für', by: 'Erstellt von', date: 'Datum', contents: 'Inhalt', summary: 'Zusammenfassung', top: 'Das Wichtigste zuerst',
    strengths: 'Was schon gut funktioniert', pagespeed: 'Tempo und Qualität', page: 'Seite', device: 'Gerät', mobile: 'Mobil', desktop: 'Desktop',
    scores: ['Leistung', 'Barrierefreiheit', 'Best Practices', 'SEO'], scale: 'Google Lighthouse, 0 bis 100. Gut ab 90, verbesserungswürdig von 50 bis 89, schlecht unter 50. Ein Laborwert, keine Platzierung.',
    measures: 'Empfohlene Maßnahmen', critical: 'Kritisch', high: 'Hoch', medium: 'Mittel', low: 'Niedrig', finding: 'Befund', action: 'Maßnahme', benefit: 'Nutzen', effort: 'Aufwand (geschätzt)', who: 'Wer',
    roadmap: 'Fahrplan', next: 'Nächste Schritte', method: 'So wurde geprüft', limits: 'Was dieser Report nicht abdeckt', count: 'Maßnahmen nach Priorität',
  },
};
const PRIORITIES = { critical: '#b3261e', high: '#b45309', medium: '#1d5fa8', low: '#5b6470' };
const IMAGES = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const text = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
const paragraphs = (list) => (list || []).map((p) => `<p>${text(p)}</p>`).join('');
const bullets = (list, cls = '') => (list?.length ? `<ul class="${cls}">${list.map((i) => `<li>${text(i)}</li>`).join('')}</ul>` : '');

function validate(d) {
  const wrong = [];
  const list = (value, name, each) => {
    if (value === undefined) return;
    if (!Array.isArray(value)) wrong.push(`${name} must be a list`);
    else value.forEach((v, i) => each?.(v ?? {}, `${name}[${i}]`));
  };
  const words = (v, name) => { if (typeof v !== 'string' || !v.trim()) wrong.push(`${name} must be text`); };
  for (const key of ['site', 'date', 'lang']) words(d[key], key);
  if (!d.summary?.length) wrong.push('summary is missing');
  if (!d.measures?.length) wrong.push('measures are missing');
  for (const key of ['summary', 'strengths', 'next', 'method', 'limits']) list(d[key], key, words);
  list(d.top, 'top', (t, n) => { words(t.title, `${n}.title`); words(t.why, `${n}.why`); });
  const seen = new Set();
  list(d.measures, 'measures', (m, n) => {
    for (const key of ['title', 'finding', 'action']) words(m[key], `${n}.${key}`);
    if (!PRIORITIES[m.priority]) wrong.push(`${n}.priority must be critical, high, medium or low`);
    if (!Number.isInteger(m.no) || seen.has(m.no)) wrong.push(`${n}.no must be a whole number used once`);
    seen.add(m.no);
  });
  list(d.pagespeed?.rows, 'pagespeed.rows', (r, n) => {
    words(r.page, `${n}.page`);
    if (!['mobile', 'desktop'].includes(r.device)) wrong.push(`${n}.device must be mobile or desktop`);
    if (r.scores?.length !== 4 || r.scores.some((s) => s !== null && !(Number.isInteger(s) && s >= 0 && s <= 100))) wrong.push(`${n}.scores needs 4 values from 0 to 100, null for not measured`);
  });
  list(d.sections, 'sections', (s, n) => {
    words(s.title, `${n}.title`);
    list(s.text, `${n}.text`, words);
    list(s.points, `${n}.points`, words);
    list(s.after, `${n}.after`, words);
    if (s.table && (!Array.isArray(s.table.head) || !Array.isArray(s.table.rows) || s.table.rows.some((r) => r?.length !== s.table.head.length))) wrong.push(`${n}.table: every row needs as many cells as the head`);
  });
  list(d.roadmap, 'roadmap', (r, n) => { words(r.title, `${n}.title`); list(r.items, `${n}.items`, words); });
  if (d.from?.color && !/^#[0-9a-f]{6}$/i.test(d.from.color)) wrong.push('from.color must look like #1f6f5c');
  if (!LABELS[d.lang?.slice(0, 2)] && !d.labels) wrong.push(`no labels for "${d.lang}": translate them in "labels"`);
  const open = JSON.stringify(d).match(/\b(TODO|TBD|XXX|lorem ipsum)\b|\[…\]|\[\.\.\.\]/i);
  if (open) wrong.push(`unfinished text: ${open[0]}`);
  if (wrong.length) throw new Error(`the report is incomplete:\n  - ${wrong.join('\n  - ')}`);
}

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function gauge(score, name) {
  const color = score === null ? '#8a929c' : score >= 90 ? '#18794e' : score >= 50 ? '#b45309' : '#b3261e';
  const length = 2 * Math.PI * 26;
  return `<div class="gauge"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" fill="none" stroke="#e6e9ec" stroke-width="6"/>
    ${score ? `<circle cx="32" cy="32" r="26" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(length * score) / 100} ${length}" transform="rotate(-90 32 32)"/>` : ''}
    <text x="32" y="38" text-anchor="middle" fill="${color}">${score ?? '–'}</text></svg><span>${esc(name)}</span></div>`;
}

function render(d, logo) {
  const swiss = /^de-(CH|LI)$/i.test(d.lang) ? (v) => JSON.parse(JSON.stringify(v).replaceAll('ß', 'ss')) : (v) => v;
  const t = { ...LABELS.en, ...swiss(LABELS[d.lang.slice(0, 2)] || {}), ...d.labels };
  const accent = d.from?.color || '#1f5c4d';
  const onAccent = 1.05 / (light(accent) + 0.05) >= 4.5 ? '#ffffff' : '#111418';
  const ink = onAccent === '#ffffff' ? accent : '#111418'; // a pale brand colour is unreadable as text on white
  const chapters = [];
  const chapter = (title, body) => { if (body) chapters.push({ title, body, id: `c${chapters.length + 1}` }); };
  const table = ({ head, rows }) => `<table><thead><tr>${head.map((h) => `<th scope="col">${text(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${text(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  const counts = Object.keys(PRIORITIES).map((p) => [p, d.measures.filter((m) => m.priority === p).length]);
  chapter(t.summary, `${paragraphs(d.summary)}
    <h3>${esc(t.count)}</h3><div class="counts">${counts.map(([p, n]) => `<div style="--c:${n ? PRIORITIES[p] : '#5b6470'}"><b>${n}</b><span>${esc(t[p])}</span></div>`).join('')}</div>
    ${d.top?.length ? `<h3>${esc(t.top)}</h3><ol class="top">${d.top.map((i) => `<li><strong>${text(i.title)}</strong><p>${text(i.why)}</p></li>`).join('')}</ol>` : ''}
    ${d.strengths?.length ? `<h3>${esc(t.strengths)}</h3>${bullets(d.strengths, 'good')}` : ''}`);
  if (d.pagespeed?.rows?.length) {
    chapter(t.pagespeed, `<p class="note">${esc(t.scale)}</p>${d.pagespeed.rows.map((r) => `<div class="speed"><div><strong>${esc(r.page)}</strong><span>${esc(t[r.device])}</span></div>${r.scores.map((s, i) => gauge(s, t.scores[i])).join('')}</div>`).join('')}${d.pagespeed.note ? `<p class="after">${text(d.pagespeed.note)}</p>` : ''}`);
  }
  for (const s of d.sections || []) chapter(s.title, `${paragraphs(s.text)}${bullets(s.points)}${s.table ? table(s.table) : ''}${paragraphs(s.after)}`);
  const line = (label, value) => (value ? `<dt>${esc(label)}</dt><dd>${text(value)}</dd>` : '');
  chapter(t.measures, (d.measuresNote ? `<p>${text(d.measuresNote)}</p>` : '') + d.measures.map((m) => `<article class="measure" style="--c:${PRIORITIES[m.priority]}"><header><b>${m.no}</b><h3>${text(m.title)}</h3><span>${esc(t[m.priority])}</span></header>
    <dl>${line(t.finding, m.finding)}${line(t.action, m.action)}${line(t.benefit, m.benefit)}${line(t.effort, m.effort)}${line(t.who, m.who)}</dl></article>`).join(''));
  chapter(t.roadmap, d.roadmap?.length && `<div class="roadmap">${d.roadmap.map((r) => `<section><h3>${text(r.title)}</h3>${r.when ? `<p class="when">${text(r.when)}</p>` : ''}${bullets(r.items)}</section>`).join('')}</div>`);
  chapter(t.next, d.next?.length && `<ol class="keep">${d.next.map((n) => `<li>${text(n)}</li>`).join('')}</ol>${d.from?.contact?.length ? `<address>${[d.from.name, ...d.from.contact].filter(Boolean).map(text).join('<br>')}</address>` : ''}`);
  chapter(t.method, bullets(d.method));
  chapter(t.limits, bullets(d.limits));

  const title = d.title || t.title;
  const quoted = (s) => `"${String(s).replace(/[\\"<\n\r]/g, ' ')}"`; // ends up in CSS
  return `<!doctype html><html lang="${esc(d.lang)}"><head><meta charset="utf-8"><title>${esc(`${title}: ${d.site}`)}</title><style>
@page { size: A4; margin: 20mm 18mm 20mm; @bottom-left { content: ${quoted(`${d.site} · ${d.date}`)}; font: 8pt "Inter", "Helvetica Neue", Arial, "Liberation Sans", sans-serif; color: #5b6470; } @bottom-right { content: counter(page) " / " counter(pages); font: 8pt "Inter", "Helvetica Neue", Arial, "Liberation Sans", sans-serif; color: #5b6470; } }
@page cover { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 10pt/1.55 "Inter", "Helvetica Neue", Arial, "Liberation Sans", sans-serif; color: #1b2026; overflow-wrap: anywhere; }
h1, h2, h3 { line-height: 1.2; break-after: avoid; overflow-wrap: break-word; }
h2 { font-size: 20pt; font-weight: 650; margin: 0 0 6mm; letter-spacing: -.01em; color: ${ink}; }
h3 { font-size: 12pt; margin: 7mm 0 2.5mm; }
p { margin: 0 0 3mm; orphans: 3; widows: 3; } a { color: inherit; } ul, ol { margin: 0 0 4mm; padding-left: 5.5mm; } li { margin-bottom: 1.5mm; break-inside: avoid; }
.cover { page: cover; height: 297mm; overflow: hidden; padding: 24mm 22mm; display: flex; flex-direction: column; background: ${accent}; color: ${onAccent}; break-after: page; }
.cover .sender { min-height: 18mm; font-size: 13pt; font-weight: 600; } .cover .sender span { display: inline-block; background: #fff; padding: 4mm 5mm; border-radius: 2mm; } .cover img { display: block; height: 14mm; width: auto; max-width: 60mm; object-fit: contain; }
.cover h1 { font-size: 34pt; font-weight: 650; letter-spacing: -.02em; margin: auto 0 5mm; } .cover .site { font-size: 17pt; margin: 0 0 auto; }
.cover dl { display: flex; gap: 14mm; margin: 0; padding-top: 6mm; border-top: .3mm solid currentColor; } .cover dt { font-size: 8.5pt; } .cover dd { margin: 1mm 0 0; font-weight: 600; }
nav { break-after: page; } nav ol { list-style: none; padding: 0; counter-reset: n; } nav li { counter-increment: n; border-bottom: .2mm solid #dfe3e7; margin: 0; } nav a { display: block; padding: 3mm 0; text-decoration: none; font-size: 11.5pt; } nav a::before { content: counter(n); display: inline-block; width: 10mm; color: #5b6470; }
.chapter { margin-bottom: 14mm; } .fresh { break-before: page; } .whole { break-inside: avoid; } code { font-family: "Liberation Mono", Menlo, Consolas, monospace; font-size: .92em; } .note { color: #4a535e; font-size: 9pt; }
.counts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; margin: 0 0 6mm; break-inside: avoid; } .counts div { border: .3mm solid #dfe3e7; border-radius: 2mm; padding: 4mm; } .counts b { display: block; font-size: 21pt; line-height: 1.1; color: var(--c); } .counts span { font-size: 9pt; }
.top li::marker { font-weight: 700; color: ${ink}; } .top p { margin: .5mm 0 2mm; } .good { list-style: none; padding: 0; } .good li { padding-left: 6mm; position: relative; } .good li::before { content: "✓"; position: absolute; left: 0; color: #18794e; font-weight: 700; }
.speed { display: grid; grid-template-columns: 1.5fr repeat(4, 1fr); align-items: center; gap: 3mm; padding: 2.4mm 0; border-bottom: .2mm solid #dfe3e7; break-inside: avoid; } .speed strong, .speed > div:first-child span { display: block; } .speed > div:first-child span { color: #4a535e; font-size: 9pt; }
.after { margin-top: 4mm; }
.gauge { text-align: center; } .gauge svg { width: 12.5mm; } .gauge text { font-size: 17px; font-weight: 700; } .gauge span { display: block; font-size: 7.5pt; color: #4a535e; overflow-wrap: normal; }
table { width: 100%; border-collapse: collapse; margin: 3mm 0 5mm; font-size: 9pt; line-height: 1.45; } th { text-align: left; border-bottom: .5mm solid ${ink}; } th, td { padding: 2.2mm 2.5mm 2.2mm 0; vertical-align: top; overflow-wrap: break-word; hyphens: auto; } td { border-bottom: .2mm solid #dfe3e7; } tr { break-inside: avoid; } thead { display: table-header-group; }
.measure { border: .3mm solid #dfe3e7; border-radius: 2mm; padding: 4mm 5mm; margin-bottom: 4mm; break-inside: avoid; } .measure header { display: flex; align-items: baseline; gap: 3mm; margin-bottom: 2mm; } .measure header b { color: #5b6470; } .measure h3 { margin: 0; flex: 1; font-size: 11pt; } .measure header span { font-size: 8pt; font-weight: 700; color: #fff; background: var(--c); border-radius: 1mm; padding: .7mm 2mm; white-space: nowrap; }
.measure dl { display: grid; grid-template-columns: 31mm 1fr; gap: 1.2mm 3mm; margin: 0; font-size: 9.3pt; } .measure dt { color: #4a535e; } .measure dd { margin: 0; }
.roadmap section { border-left: .8mm solid ${ink}; padding: 0 0 1mm 5mm; margin-bottom: 6mm; break-inside: avoid; } .roadmap h3 { margin: 0; } .when { color: #4a535e; font-size: 9pt; }
.keep { break-inside: avoid; break-after: avoid; } address { font-style: normal; margin-top: 6mm; break-inside: avoid; break-before: avoid; }
</style></head><body>
<section class="cover"><div class="sender">${logo ? `<span><img src="${logo}" alt="${esc(d.from?.name)}"></span>` : esc(d.from?.name)}</div><h1>${esc(title)}</h1><p class="site">${esc(d.site)}</p>
<dl>${[[t.for, d.client], [t.by, d.from?.name], [t.date, d.date]].filter(([, v]) => v).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>
<nav><h2>${esc(t.contents)}</h2><ol>${chapters.map((c) => `<li><a href="#${c.id}">${text(c.title)}</a></li>`).join('')}</ol></nav>
${chapters.map((c) => `<section class="chapter${[t.pagespeed, t.measures].includes(c.title) ? ' fresh' : [t.method, t.limits].includes(c.title) ? ' whole' : ''}" id="${c.id}"><h2>${text(c.title)}</h2>${c.body}</section>`).join('\n')}
</body></html>`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2), { out: '', format: '', html: '', help: true });
  if (opts.help || opts._.length !== 1 || !opts.out) { console.log(USAGE); process.exitCode = opts.help ? 0 : 2; return; }
  const format = opts.format || 'A4';
  if (!['A4', 'Letter'].includes(format)) throw new Error('--format knows A4 and Letter');
  const data = JSON.parse(await readFile(opts._[0], 'utf8'));
  validate(data);
  let logo = '';
  if (data.from?.logo) {
    const file = resolve(dirname(opts._[0]), data.from.logo), type = IMAGES[extname(file).toLowerCase()];
    if (!type) throw new Error('from.logo must be svg, png, jpg or webp');
    logo = `data:${type};base64,${(await readFile(file)).toString('base64')}`;
  }
  let html = render(data, logo);
  if (format === 'Letter') html = html.replace('size: A4', 'size: Letter').replace('height: 297mm', 'height: 279.4mm');
  if (opts.html) await writeFile(opts.html, html);

  const { load } = ensureTools();
  const executablePath = await findChrome(load);
  const { default: puppeteer } = await load('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath, headless: true, args: process.getuid?.() === 0 ? ['--no-sandbox'] : [] });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setOfflineMode(true); // everything is inside the document, nothing may be loaded
    await page.setContent(html, { waitUntil: 'load' });
    await mkdir(dirname(resolve(opts.out)), { recursive: true });
    await page.pdf({ path: opts.out, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  } finally { await browser.close(); }
  console.log(`written: ${resolve(opts.out)}\n${data.measures.length} measures. Open every page before you hand it over.`);
}

main().catch((e) => { console.error(`report-pdf: ${e.message}`); process.exitCode = 2; });
