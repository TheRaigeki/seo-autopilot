#!/usr/bin/env node
// Guards look and function while a site is being optimised: capture before, capture after, compare.
// Exit code: 0 same, 1 differences, 2 could not run.

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ensureTools, findChrome, openTarget, parseArgs, slug } from './lib/browser.mjs';

const USAGE = `Usage:
  node visual-diff.mjs capture <build-folder | url> --out <folder> [--pages /,/pricing/] [--states states.json] [--hide ".clock,.ad"]
  node visual-diff.mjs compare <before> <after> [--out <folder>] [--tolerance 0.1]

capture    Full-page screenshots at phone and desktop width, plus the visible text, links,
           buttons, form fields, script errors and failed requests
--states   What to do before an extra capture, so that menus, forms and calculators are checked too:
           [{ "page": "/", "name": "menu open", "only": "mobile", "do": [["click", ".burger"]] },
            { "page": "/", "name": "3 lamps", "do": [["fill", "#amount", "3"], ["click", "#go"], ["wait", 500]] }]
           Steps: click, hover, press <key>, fill <value>, wait <ms>
--hide     Selectors of parts that change on every visit
compare    Share of changed pixels and every other difference. A pixel counts as changed
           when a colour channel moves by more than 24 of 255, so check image quality by eye
--tolerance  Percent of pixels that may differ (default 0.1)`;

const SIZES = { mobile: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, desktop: { width: 1440, height: 900, deviceScaleFactor: 1 } };

async function launch() {
  const { load } = ensureTools();
  const executablePath = await findChrome(load);
  const { default: puppeteer } = await load('puppeteer-core');
  return puppeteer.launch({ executablePath, headless: true, args: process.getuid?.() === 0 ? ['--no-sandbox'] : [] });
}

async function act(page, steps) {
  for (const [action, where, value] of steps) {
    if (action === 'wait') { await new Promise((r) => setTimeout(r, where)); continue; }
    if (action === 'press') { await page.keyboard.press(where); continue; }
    const element = await page.waitForSelector(where, { visible: true, timeout: 5000 });
    if (action === 'click') await element.click();
    else if (action === 'hover') await element.hover();
    else if (action === 'fill') {
      if ((await element.evaluate((e) => e.tagName)) === 'SELECT') { await element.select(String(value)); continue; }
      await element.evaluate((e) => { e.focus(); e.select?.(); });
      await page.keyboard.type(String(value));
    } else throw new Error(`unknown step "${action}"`);
  }
}

async function capture(target, opts) {
  if (!opts.out) throw new Error('capture needs --out');
  await mkdir(opts.out, { recursive: true });
  const states = opts.states ? JSON.parse(await readFile(opts.states, 'utf8')) : [];
  const site = await openTarget(target);
  const browser = await launch();
  try {
    const views = [...(opts.pages ? opts.pages.split(',') : [site.first]).map((path) => ({ page: path, name: '', do: [] })), ...states];
    for (const { page: path, name: state, do: steps, only } of views) {
      for (const [size, viewport] of Object.entries(SIZES)) {
        if (only && only !== size) continue;
        const context = await browser.createBrowserContext(); // a fresh one, or cached requests hide errors
        const page = await context.newPage();
        const errors = new Set();
        const clean = (text) => text.replaceAll(site.base, '');
        page.on('pageerror', (e) => errors.add(`script error: ${clean(e.message)}`));
        page.on('console', (m) => { if (m.type() === 'error') errors.add(`console: ${clean(m.text())}`); });
        page.on('response', (r) => { if (r.status() >= 400) errors.add(`${r.status()}: ${clean(r.url())}`); });
        await page.setViewport(viewport);
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.goto(new URL(path, site.base).href, { waitUntil: 'networkidle2', timeout: 60000 });
        const hide = opts.hide ? `${opts.hide}{visibility:hidden!important}` : '';
        await page.addStyleTag({ content: `*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}${hide}` }).catch(() => {});
        await page.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
          scrollTo(0, 0);
          await document.fonts.ready;
          await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
        });
        await page.waitForNetworkIdle({ idleTime: 300, timeout: 10000 }).catch(() => {});
        try { await act(page, steps); } catch (e) { throw new Error(`state "${state}" on ${path} ${size}: ${e.message}`); }
        await new Promise((r) => setTimeout(r, steps.length ? 300 : 0));
        const controls = await page.evaluate((base) => {
          const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.value || e.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
          const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
          return [...document.querySelectorAll('a[href],button,input,select,textarea,summary,[role=button],video,iframe')].filter(seen)
            .map((e) => `${e.tagName.toLowerCase()}${e.type && e.tagName !== 'A' ? `[${e.type}]` : ''} "${name(e)}"${e.href ? ` → ${e.href.replace(base, '')}` : ''}`);
        }, site.base);
        const text = await page.evaluate(() => document.body.innerText.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean));
        const file = `${slug(path)}${state ? `.${slug(state)}` : ''}.${size}`;
        await page.screenshot({ path: join(opts.out, `${file}.png`), fullPage: true });
        await writeFile(join(opts.out, `${file}.json`), JSON.stringify({ path, size, state, controls, text, errors: [...errors] }, null, 2));
        console.log(`captured ${path} ${size}${state ? ` (${state})` : ''}`);
        await context.close();
      }
    }
  } finally { await browser.close(); site.close(); }
}

async function compare(before, after, opts) {
  const tolerance = Number(opts.tolerance ?? 0.1);
  const files = (await readdir(before)).filter((f) => f.endsWith('.png'));
  if (!files.length) throw new Error(`no screenshots in ${before}`);
  if (opts.out) await mkdir(opts.out, { recursive: true });
  const browser = await launch();
  let changed = 0;
  try {
    const page = await browser.newPage();
    for (const file of files) {
      const notes = [];
      const [a, b] = await Promise.all([before, after].map((d) => readFile(join(d, file)).catch(() => null)));
      if (!b) { console.log(`MISSING  ${file} has no counterpart in ${after}`); changed++; continue; }
      const diff = await page.evaluate(async (left, right) => {
        const read = async (data) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          return image;
        };
        const [x, y] = await Promise.all([read(left), read(right)]);
        const w = Math.max(x.width, y.width), h = Math.max(x.height, y.height);
        const pixels = (image) => {
          const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
          c.fillStyle = '#f0f';
          c.fillRect(0, 0, w, h);
          c.drawImage(image, 0, 0);
          return c.getImageData(0, 0, w, h);
        };
        const p = pixels(x).data, q = pixels(y).data;
        const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext('2d'), out = ctx.createImageData(w, h);
        let count = 0, top = -1, bottom = -1;
        for (let i = 0; i < p.length; i += 4) {
          const far = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 24;
          if (far) { count++; const row = Math.floor(i / 4 / w); if (top < 0) top = row; bottom = row; }
          const grey = 200 + (p[i] + p[i + 1] + p[i + 2]) / 14;
          out.data.set(far ? [220, 0, 60, 255] : [grey, grey, grey, 255], i);
        }
        ctx.putImageData(out, 0, 0);
        const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
        let text = '';
        for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return { share: (count / (w * h)) * 100, top, bottom, heights: [x.height, y.height], image: btoa(text) };
      }, a.toString('base64'), b.toString('base64'));
      if (diff.heights[0] !== diff.heights[1]) notes.push(`page height ${diff.heights[0]} → ${diff.heights[1]} px`);
      if (diff.share > 0) notes.push(`${diff.share.toFixed(3)} % of pixels differ, between ${diff.top} and ${diff.bottom} px from the top`);
      const list = async (d) => JSON.parse(await readFile(join(d, file.replace(/png$/, 'json')), 'utf8'));
      const [old, now] = [await list(before), await list(after)];
      const minus = (x, y) => { const rest = [...y]; return x.filter((v) => { const i = rest.indexOf(v); if (i < 0) return true; rest.splice(i, 1); return false; }); };
      const lost = minus(old.controls, now.controls), added = minus(now.controls, old.controls), errors = minus(now.errors, old.errors);
      const textLost = minus(old.text, now.text), textNew = minus(now.text, old.text);
      lost.forEach((x) => notes.push(`gone: ${x}`));
      added.forEach((x) => notes.push(`new: ${x}`));
      textLost.forEach((x) => notes.push(`text gone: "${x.slice(0, 100)}"`));
      textNew.forEach((x) => notes.push(`text new: "${x.slice(0, 100)}"`));
      errors.forEach((x) => notes.push(`new error: ${x}`));
      const bad = diff.share > tolerance || diff.heights[0] !== diff.heights[1] || lost.length || added.length || textLost.length || textNew.length || errors.length;
      if (bad) changed++;
      console.log(`${bad ? 'CHANGED ' : 'same    '} ${old.path} ${old.size}${old.state ? ` (${old.state})` : ''}`);
      notes.slice(0, 15).forEach((n) => console.log(`           ${n}`));
      if (opts.out && diff.share > 0) await writeFile(join(opts.out, file), Buffer.from(diff.image, 'base64'));
    }
  } finally { await browser.close(); }
  console.log(changed ? `\n${changed} of ${files.length} views changed` : `\nAll ${files.length} views look the same`);
  process.exitCode = changed ? 1 : 0;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const opts = parseArgs(rest, { out: '', pages: '', states: '', hide: '', tolerance: '', help: true });
  if (command === 'capture' && opts._.length === 1) return capture(opts._[0], opts);
  if (command === 'compare' && opts._.length === 2) return compare(...opts._, opts);
  console.log(USAGE);
  process.exitCode = command === '--help' ? 0 : 2;
}

main().catch((e) => { console.error(`visual-diff could not run: ${e.message}`); process.exitCode = 2; });
