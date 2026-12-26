# Technical work

Contents: [Frameworks](#frameworks) · [Crawling](#crawling-and-rendering) · [Metadata](#page-metadata) · [Languages](#languages-and-regions) · [Sitemap](#sitemap) · [robots.txt](#robotstxt-and-ai-crawlers) · [noindex](#keeping-pages-out-of-search) · [Structured data](#structured-data) · [Speed and images](#speed-and-images) · [Analytics](#analytics) · [Build check](#build-check)

## Frameworks

Use the native mechanism, and check its documentation for the installed major version.

| Stack | Where it goes | Watch out for |
|---|---|---|
| Next.js (App Router) | `metadata` / `generateMetadata` with `metadataBase`, `app/sitemap.ts`, `app/robots.ts`, `opengraph-image` | `canonical` in the root layout is inherited by every page. `alternates` is replaced as a whole, not merged. `redirect()` is temporary, `permanentRedirect()` is not |
| Astro | Shared layout with props, `@astrojs/sitemap`, `site` in the config | `trailingSlash` and `build.format` must match the canonical. The sitemap needs `lastmod` passed in with `serialize`; `new Date()` there is a build timestamp |
| Nuxt | `useSeoMeta`, `useHead`, route rules for prerendering and redirects | Client-only components are missing from the HTML |
| SvelteKit | `<svelte:head>`, `prerender`, `+server.ts` for the sitemap | `trailingSlash` page option |
| Vite, CRA, other single-page apps | Prerender the public pages, or move them to a static generator | Without it, every page has the same empty HTML. Usually the most important finding of all |
| Plain HTML | The files themselves; a small build script if there are more than about ten pages | Head blocks drift apart when copied by hand |
| WordPress | One SEO plugin for titles, sitemap and schema; theme for headings | Two SEO plugins produce doubled tags. "Discourage search engines" must be off |
| Website builder | Page settings, redirect manager | Little control over headers. Change what is possible, do not fight the rest |

## Crawling and rendering

- Main content, headings, links and structured data belong in the initial HTML. Google renders JavaScript, many AI crawlers do not.
- Real links (`<a href>`), not click handlers.
- 200 for pages, real 404 or 410 for missing ones, with a helpful error page. An error page with status 200 is a soft 404.
- One address per page: decide on trailing slash, lower case, no duplicate parameters. Redirect other forms permanently.

## Page metadata

- **Title:** unique, topic first, brand last. Around 50 to 60 characters is a practical target, not a limit.
- **Description:** unique, says what the page offers, around 150 to 160 characters. Not a ranking factor, but it influences clicks. Google may replace it.
- **Canonical:** absolute URL of the page itself.
- **One H1**, then a logical heading order.
- **Open Graph and Twitter card:** title, description, URL, locale, image of 1200 × 630 pixels with an absolute URL.
- **Preview image:** generate it from a template so it can be refreshed. Outdated ones are easily overlooked after a rebrand.
- Favicon, Apple touch icon, web manifest.

## Languages and regions

- Each language has its own URL. No switching on the same URL, no forced redirect by IP or browser language.
- `hreflang` for every version including the page itself, in both directions. Google ignores one-sided tags.
- Region codes only when the region is meant (`en-GB`, not `en-UK`). `x-default` as the fallback.
- `<html lang>`, `og:locale` and `inLanguage` must agree.
- No `hreflang` for pages that exist in one language only. The language switcher then leads to a page that exists.
- Localize, not just translate: terms, currency, dates, sample companies, legal references. Recommend a native speaker for proofreading, and say which languages you are less sure about.

## Sitemap

- Generated in the build: all indexable canonical URLs and nothing else.
- `lastmod` only with the real date of the last content change. Take it from the content data, or from `git log -1 --format=%cI -- <source file>` if the build has the history (shallow clones in CI do not). No reliable date: leave it out.
- No `priority`, no `changefreq`. Google ignores both.
- Name it in `robots.txt`.

## robots.txt and AI crawlers

| Operator | Search and citations | Fetch on a user's request | Training |
|---|---|---|---|
| OpenAI | `OAI-SearchBot` | `ChatGPT-User` | `GPTBot` |
| Anthropic | `Claude-SearchBot` | `Claude-User` | `ClaudeBot` |
| Perplexity | `PerplexityBot` | `Perplexity-User` (generally ignores robots.txt) | none stated |
| Google | `Googlebot` | – | `Google-Extended` (a robots.txt token without its own crawler; no effect on Google Search) |
| Microsoft | `Bingbot` | – | – |

Allow everything:

```
User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```

Search yes, training no: add this above the sitemap line.

```
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
Disallow: /
```

- A crawler follows only the most specific group that names it. Rules under `*` no longer apply to a bot with its own group, so repeat them there.
- Never block files needed for rendering.
- **Cloudflare can change the file on the way out.** Its managed robots.txt puts a block in front of the site's own rules that shuts out training crawlers, and with other settings search and agent crawlers too. It is visible only in the live answer, not in the project, so owners often do not know. The checker reports it as `robots-cloudflare`. Ask whether it was a decision. If not, GUIDE: Cloudflare dashboard, **Security Settings**, filter **Bot traffic**, **AI Crawler and Agent access policies**, set the policy to allow. The same page can also block crawlers at the network edge, so check the live answer again afterwards.
- **Usage preferences** (`Content-Signal`, or `Content-Usage` in the IETF draft) state whether content may be used for search, AI answers or training. They do not make a site easier to find, so do not add them for visibility. Read existing ones: `ai-input=no` or `search=no` works against being cited, and the checker warns about it. If the user wants no training, the crawler rules above are the established way. The standard is still a draft with changing names.
- A correct robots.txt does not help if a CDN or firewall answers with 403 or a challenge. The checker's live run gives a first hint; the CDN's bot settings give the answer.

## Keeping pages out of search

- `noindex` for thank-you pages, internal search, staging, customer areas, and legal pages if wanted. For PDFs and other files, the header `X-Robots-Tag: noindex`.
- **Do not also block such a page in robots.txt.** The crawler has to read the page to see the `noindex`.
- Private content needs a login. robots.txt and `noindex` are not access control.
- If the law requires a detail the user wants to keep private, such as an address in a legal notice, say so and offer `noindex` for that page.

## Structured data

- JSON-LD, ideally one connected `@graph` per page with stable `@id` values. Use a different `@id` per language if the content differs.
- Basis: Organization (or a fitting subtype), WebSite, WebPage, plus the types for the site type. BreadcrumbList only where breadcrumbs are visible.
- Build it from the same data as the visible page, so prices and names cannot drift apart.
- `sameAs` only with real, official profiles. `dateModified` only with a real date that is also visible.
- `disambiguatingDescription` if the brand name is easily confused.
- Ratings only for genuine reviews visible on the page. Google requires a rating or review for software rich results; without one the markup is valid but not eligible. That is no reason to invent one.
- Google needs no special schema for its AI features.

Validate the syntax with the checker. For Google eligibility, the Rich Results Test (`https://search.google.com/test/rich-results`) is the reference.

## Speed and images

The work itself is in `pagespeed.md`. Targets for real users at the 75th percentile: LCP at most 2.5 s, INP at most 200 ms, CLS at most 0.1.

- Phone: no sideways scrolling, readable text, large tap targets.
- `<img>` with meaningful `alt` and file names; decorative images get `alt=""`. Google does not index CSS background images.

## Analytics

- Cookie-free tools can reduce the need for consent banners, depending on the country. Do not give a legal guarantee.
- Track the main action per place (`signup-header`, `signup-pricing`), downloads, and use of free tools.
- Keep first source, campaign, referrer and landing page for conversions. They can travel in the link instead of being stored on the device.
- Never send personal data as event values. Update the privacy policy to match.
- Note the date of major changes in `SEO.md`.

## Build check

Copy `scripts/seo-check.mjs` into the project (it is one file without dependencies) and run it after the build:

```json
"check:seo": "node scripts/seo-check.mjs dist --origin https://example.com"
```

It exits with 1 on errors, so a broken link or a missing title stops the release. Add it to the CI or the release script the project already has. Use `--ignore rule-id` for a rule that does not fit, rather than deleting checks. For project-specific mistakes, such as a forbidden spelling of the brand, add a few lines of your own next to it. A private name must not be written into such a check, because the check is in the repository: read it from an environment variable or an ignored local file, and search the finished build for it once yourself.

Then add the maintenance rules to the project's instruction file (`AGENTS.md`, `CLAUDE.md`, or the README if there is neither), short: definition sentence, spelling of the brand, "every new page needs title, description, internal link and all languages", "price changes touch website, structured data, comparisons, directories, preview image", "dates change only with content".
