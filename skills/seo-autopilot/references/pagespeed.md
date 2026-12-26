# PageSpeed: 100 without changing the site

Goal: 100 in Performance, Accessibility, Best Practices and SEO, on mobile and desktop, for one page of every type. The site looks and works exactly as before. If something outside your reach prevents 100, get as close as possible and say honestly what stops the rest.

Contents: [Loop](#the-loop) · [Rules](#rules) · [Fixes](#what-usually-helps) · [Visible changes](#when-a-fix-would-be-visible) · [When 100 is out of reach](#when-100-is-out-of-reach) · [Live](#after-publishing)

## The loop

1. **Choose pages:** one per type (home, product, article, form …), plus the heaviest one. Include pages with maps, videos, embeds or sliders.
2. **Freeze look and function before the first speed change.** Content and SEO changes from the plan come before this loop, because they are meant to be visible. Hide only parts that really differ on every visit.

   ```bash
   node <skill>/scripts/visual-diff.mjs capture <build-folder | url> --pages /,/pricing/ --states <temp>/states.json --out <temp>/before
   ```

   `states.json` lists everything behind a click: open menu, tabs, dialog, calculator result, form errors (`visual-diff.mjs --help` shows the format). Use the same file for both captures. If analytics events are derived from link or button texts, keep those texts, or the statistics break.
3. **Measure.** Use the production build: a build folder, or the production server of a server-rendered site. Never a dev server.

   ```bash
   node <skill>/scripts/pagespeed.mjs <build-folder | url> --pages /,/pricing/ --out <temp>/reports
   ```

   The first use installs Lighthouse into the user's cache folder, not into the project. Chrome or Chromium has to be installed.
   "Another page was measured" means a redirect, often by browser language. Those values say nothing about the page you asked for: measure it again as the warning describes.
4. **Fix the largest item first.** The list under "what still costs points" names the audit, the element and the possible gain. The full reports in `--out` hold the details.
5. **Guard.** Build, capture again, compare. Then use the changed functions with real clicks, and run the project's tests if it has any.

   ```bash
   node <skill>/scripts/visual-diff.mjs compare <temp>/before <temp>/after --out <temp>/diff
   ```

   A difference you did not announce is a bug: look at the diff image, and undo or correct the change. New accessible names show up as "gone" and "new"; that is expected. Tiny shifts from re-encoded images are fine if you cannot see them side by side.
6. **Repeat** from 3 until every value is 100. 99 is not finished as long as the list still names something you can fix. Use `--runs 1` while working and `--runs 5` for the final number. Stop early only when every remaining item is outside your reach or needs a decision, or when three different attempts at it brought nothing. Then go to "When 100 is out of reach".

## Rules

- **Nothing disappears to win points.** No removed features, no images cut, no animations dropped, no embeds deleted without the user's decision.
- **No tricks.** Do not detect Lighthouse or its user agent, do not serve tools a lighter page, do not hold back content until the first scroll or tap just to keep it out of the measurement. Visitors would get a slower page than the number says.
- **Analytics, consent banners, payment and chat stay.** Load them later if their function allows it; check that they still record and open. Never let tracking run before consent.
- **Runs vary by a few points.** Judge the median, and do not chase a single bad run. Close other heavy programs.
- **Local is not live.** A local run has no real network delay to the server and no CDN. Server response time, compression and caching count only on the live address.

## What usually helps

| Finding | Fix without a visible change |
|---|---|
| Large main image (LCP) | AVIF or WebP at the displayed size times 2, `srcset` and `sizes`, `fetchpriority="high"`, no lazy loading, real `<img>` in the HTML instead of a background set by a script |
| Huge source files | Keep the originals outside the published folder, publish only the generated sizes. `sharp`, ImageMagick or `avifenc` do it; use what the project or the machine already has, and compare quality by eye |
| Other images | Same formats, `loading="lazy"` below the fold, `width` and `height` |
| Render-blocking CSS | Inline what the first view needs or all of it if small, load the rest without blocking, remove unused rules |
| Render-blocking scripts | `defer` or `type="module"`, move to the end, split by page |
| Unused JavaScript | Load code where it is used, import single functions, replace a library used for one effect, remove old polyfills |
| Long tasks (TBT) | Break up work, start widgets when the browser is idle or they come into view, hydrate only interactive parts |
| Fonts | Self-host as WOFF2, subset, preload one or two, `font-display: swap` with `size-adjust` fallback so nothing jumps |
| Layout shift (CLS) | Reserve space for images, embeds and late content. A banner a script always adds belongs in the HTML; one that depends on the visitor should overlay the page |
| Embeds (video, map) | Show the provider's preview image with a button that looks the same and load the player on click. This changes one click, so announce it |
| Third-party scripts | Remove what nobody uses (ask), self-host if the licence allows, load late |
| Server response | Static or cached HTML, a CDN, a faster query |
| Transfer | Brotli or gzip, a year of caching for hashed files |
| Accessibility: names, labels, alt, language, heading order, roles | Attributes and correct elements; nothing visible changes |
| Best Practices: console errors, HTTPS, image ratio, vulnerable libraries | Fix the cause, never silence the console |
| SEO category | Already covered by `technical.md` |
| Agentic Browsing (pass count such as 2/2, no score) | Clean accessible names and roles and a stable layout solve most of it |

`is-crawlable` fails on every page that is `noindex` on purpose. That page cannot reach 100 in the SEO category, and that is correct. Measure indexable pages.

## When a fix would be visible

A few audits can only be solved by changing the design: colour contrast, very small tap targets, text that is too small, an animation that moves the layout. Find them during the baseline, so they are part of the one plan the user approves:

- Give the smallest change that passes, with values: "Grey text `#8a8a8a` → `#757575`. Hardly visible, +4 points in Accessibility, and easier to read."
- Let the user choose between that change and the lower score. Without an answer, keep the design and report the score.

## When 100 is out of reach

Sometimes it is: a slow server outside the repository, a required third-party script, a page builder that cannot be changed, a map that is the content. Such a blocker ends only the work on that item. Finish everything else first, so that nothing but the blocker costs points.

Then report the real number and the reason, per page. Do not round up, do not pick the best run, and do not call it complete without the reason:

| Page, device | Score | What blocks it | Costs about | What would solve it | Who decides |
|---|---|---|---|---|---|

Back each reason with a measurement, not a guess: the server's response time (the script lists it under "slow server"), or the score with the third-party script blocked in a test copy. If the median is 99 and single runs reach 100, say that too: the rest is variation between runs.

Offer the options that need a decision. Everything that needs none is already done at this point.

Say one honest sentence about meaning when you report: a Lighthouse score is a laboratory value. Google's ranking looks at the experience of real users (Core Web Vitals), and content and mentions weigh more. Fast pages mainly keep visitors.

## After publishing

1. Measure the live address with the same script and compare with the local result. A large gap points to server response, compression, caching or scripts added by the host. Fix what the project or its hosting settings allow and measure again. Only what is left goes into the report above.
2. For the official number, use `--psi` with a key in `PAGESPEED_API_KEY` (free, from the Google Cloud console). It also returns real-user data if the page has enough visitors. Without a key, give the user the ready link: `https://pagespeed.web.dev/analysis?url=<encoded URL>`.
3. Write the values into `SEO.md`, with date and method.
