<p align="center">
  <img src="assets/banner.svg" alt="SEO Autopilot: read, ask, plan, do, verify, guide, measure" width="100%">
</p>

<p align="center">
  <a href="https://github.com/TheRaigeki/seo-autopilot/actions/workflows/test.yml"><img src="https://github.com/TheRaigeki/seo-autopilot/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <img src="https://img.shields.io/badge/PageSpeed_target-100-2ea86b" alt="PageSpeed target 100">
  <img src="https://img.shields.io/badge/API_keys-none_required-2ea86b" alt="No API keys required">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#what-it-does">What it does</a> ·
  <a href="#install">Install</a> ·
  <a href="#pagespeed-the-target-is-100-with-the-same-look">PageSpeed</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#compared-with-2-popular-seo-skills">Comparison</a> ·
  <a href="#what-it-cannot-do">Limits</a>
</p>

**The goal: you run it once, and the SEO work on your website is done.**

Most SEO tools hand you a report. This skill for Claude Code and other coding agents does the work. It reads your project, asks one short round of questions, shows you one plan, and then fixes your site so that Google can find it, AI assistants can cite it, and visitors get it fast. The few steps that need your own accounts, it walks you through click by click.

## What it does

| | Area | What you get |
|---|---|---|
| 🔎 | **Technical SEO** | Every page can be found, read and indexed at exactly one address |
| ⚡ | **PageSpeed** | Aims for 100 in all 4 categories, on mobile and desktop, with the same look and functions |
| ✍️ | **Content** | Pages that answer what people search for, with true claims only |
| 🤖 | **AI search** | A site that ChatGPT, Claude, Perplexity and Google's AI answers can read and quote |
| 🧭 | **Your accounts** | Search Console, Bing, business profiles and directories, step by step |
| 🛡️ | **Protection** | A check in your build that stops SEO mistakes before they go live |

### The full list

**🔎 Technical SEO**
- Unique titles and descriptions, canonicals, preview images for shared links, icons
- Sitemap with honest dates, robots.txt, real 404 pages, permanent redirects
- `www`, `http` and trailing slashes leading to one address
- Structured data that matches the visible page, chosen by type of site
- Multiple languages with `hreflang`, in the pages or in the sitemap
- Apps, customer areas and staging kept out of search
- Relaunches and domain changes without losing old addresses

**⚡ PageSpeed**
- Measures Performance, Accessibility, Best Practices and SEO with Lighthouse
- Fixes images, fonts, CSS, JavaScript, layout shifts, caching and accessibility
- Repeats until every value is 100, or until nothing more is possible
- Tells you honestly what blocks the rest, such as a slow server, and what would solve it
- Compares look, text, buttons, forms and errors before and after

**✍️ Content**
- Plans and writes every page worth having: comparisons with competitors, industries, use cases, tools, guides. No fixed limit, but each needs its own content
- Writes clear answers with real numbers and sources
- Builds fair comparison pages with a date and a source for every claim
- Checks your claims against your product and never invents reviews, customers or figures

**🤖 AI search (GEO)**
- Sets access for AI crawlers, with search and training decided separately
- Makes sure your content is readable without JavaScript
- Phrases facts so that they can be quoted on their own
- Covers what Google's AI answers, Gemini, ChatGPT, Perplexity, Claude and Copilot each need, and gives you one list for all of them
- Finds out where your brand is mentioned today, and which places name your competitors but not you
- Notices when Cloudflare shuts out AI crawlers without you knowing
- Gives you 3 optional test questions to see over time whether assistants mention you

**🧭 Guidance for your accounts**
- Google Search Console and Bing Webmaster Tools, with the DNS record you need
- Google Business Profile, only if you meet customers in person. Google does not allow it for online-only businesses such as SaaS
- Directories that fit your business, with finished texts in the right length
- Places, communities and articles for first mentions, without spam
- Every step with exact clicks, values to paste and a check that it worked

**🛡️ After the launch**
- `SEO.md` in your project remembers decisions and open steps, so any later session can continue
- The build check catches broken links, missing titles and accidental `noindex`
- Review after 2 to 4 weeks: what is indexed, what people search for, what to improve next

## Install

With the [skills CLI](https://github.com/vercel-labs/skills):

```bash
npx skills add TheRaigeki/seo-autopilot
```

<details>
<summary>As a Claude Code plugin, or by hand</summary>

```text
/plugin marketplace add TheRaigeki/seo-autopilot
/plugin install seo-autopilot@seo-autopilot
```

```bash
git clone https://github.com/TheRaigeki/seo-autopilot
mkdir -p ~/.claude/skills
cp -r seo-autopilot/skills/seo-autopilot ~/.claude/skills/
```

</details>

Then open your website project and say:

> Do the SEO for this site.

**Want to see the state first?** `/seo-autopilot report` runs the same checks, changes nothing and writes `SEO-REPORT.md`: where you stand, plus a numbered list of measures. Decide later, for example "do 1 to 8 from the SEO report".

**Need something to hand to a client?** `/seo-autopilot pdf-report` turns the same findings into a designed PDF in plain language, with your name, logo and colour. It also works for a site you only have the address of. The numbers stay honest: no invented total score, no promised rankings.

<p align="center">
  <a href="assets/sample-report.pdf"><img src="assets/sample-report.webp" alt="Four pages of the sample report: cover, summary, speed and quality, recommended measures" width="100%"></a>
</p>

**[See the whole sample report (PDF)](assets/sample-report.pdf)**. The bike workshop in it and all its figures are invented.

Also works: "Get PageSpeed to 100", "Why am I not on Google?", "Set up Search Console", "Continue the SEO".

**You need** Node.js 22.19 or newer, plus Chrome or Chromium for the PageSpeed part. Lighthouse is downloaded on first use into your cache folder, never into your project.

## PageSpeed: the target is 100, with the same look

Test run on a deliberately slow demo shop with huge images, blocking scripts and missing accessibility basics:

| Page | Device | Before | After | Main content visible |
|---|---|---|---|---|
| Home | Mobile | 66 / 56 / 96 / 82 | **100 / 100 / 100 / 100** | 334.5 s → 0.8 s |
| Home | Desktop | 73 / 56 / 96 / 82 | **100 / 100 / 100 / 100** | 58.8 s → 0.4 s |
| Product | Mobile | 66 / 67 / 96 / 82 | **100 / 100 / 100 / 100** | 68.7 s → 0.9 s |
| Product | Desktop | 68 / 67 / 96 / 82 | **100 / 100 / 100 / 100** | 11.8 s → 0.2 s |

<sub>Performance / Accessibility / Best Practices / SEO. Local Lighthouse 13.9.1. Before: 1 run. After: median of 3, measured again separately once the agent had finished. One demo site, one agent run: it shows that the loop works, and does not promise the same for every site.</sub>

<details>
<summary><b>See both versions side by side</b></summary>
<br>
<img src="assets/same-look.webp" alt="Demo shop before and after. Both look the same apart from slightly darker grey text and one added paragraph." width="100%">
<br>

Left before, right after. The visible differences: slightly darker grey text for contrast, and a short paragraph with price and order address. The delivery banner also appears at once instead of after 0.6 seconds. The pictures are generated placeholders.

</details>

**How the look stays the same.** Before the speed work, the skill records screenshots, visible text, links, buttons, form fields and script errors, also after clicks such as an opened menu or a filled calculator. Afterwards it compares everything. A difference nobody announced counts as a bug.

**What if 100 is impossible?** A slow server, a required third-party script or a closed website builder can prevent it. Then the skill optimises everything else as far as it goes and reports the real score, with what blocks the rest, what it costs and what would solve it. It is instructed never to remove features or trick the measurement to win points.

## How it works

| Step | What happens | Your part |
|---|---|---|
| **1. Read** | Project, live site, SEO check, PageSpeed | nothing |
| **2. Ask** | At most 4 questions, with suggestions | answer once |
| **3. Plan** | One plan, including every visible change | approve |
| **4. Do** | Code, content, structured data, speed | nothing |
| **5. Verify** | SEO check, Lighthouse, comparison of the look | nothing |
| **6. Publish** | Asks right before anything becomes public | approve |
| **7. Guide** | One account step at a time, each one checked | follow along |
| **8. Measure** | Results after 2 to 4 weeks | share access or exports |

It never asks for passwords or keys in the chat.

**Two helpers, where the agent supports subagents:** one researches your brand and competitors while PageSpeed is being measured. The other checks the plan or report against the sources before you see it, and the finished texts before anything is published. It may only confirm, correct or remove. Without subagents, the agent does both jobs itself, one after the other.

### The tools inside

6 scripts that also work without an agent, most of them on a build folder or a live address:

| Script | Purpose |
|---|---|
| `seo-check.mjs` | More than 60 checks, and a comparison with an earlier run. 1 file without dependencies, made for your build |
| `pagespeed.mjs` | Lighthouse for many pages and devices, with a list of what still costs points |
| `visual-diff.mjs` | Compares look, text, controls and errors before and after, including clicks |
| `report-pdf.mjs` | Creates the PDF report from a JSON file, in a fixed layout |
| `search-console.mjs` | Submits sitemaps, checks indexing, reads search queries. Optional, needs your own free Google access |
| `indexnow.mjs` | Reports changed pages to Bing and others. Sends nothing without `--yes` |

```bash
cd skills/seo-autopilot/scripts
node seo-check.mjs https://example.com
node pagespeed.mjs https://example.com --pages /,/pricing/
```

## Compared with 2 popular SEO skills

Both are good, and far better known than this one. They solve a different problem.

| | **SEO Autopilot** | [claude-seo](https://github.com/AgriciDaniel/claude-seo) | [marketingskills](https://github.com/coreyhaines31/marketingskills) (`seo-audit`, `ai-seo`, `schema`) |
|---|---|---|---|
| Built for | Getting the work done | Deep audits with an action plan | Expert advice and diagnosis |
| Size | 1 skill | 30 skills, 20 agents | 3 SEO skills in a large marketing collection |
| One guided run, from questions to live site | ✅ | Separate commands | Separate skills |
| PageSpeed | Measures, fixes, repeats, aiming for 100 | Measures and recommends | Measures and recommends |
| Before and after comparison of the look | ✅ | Not documented | Not documented |
| Click-by-click Search Console and Bing setup | ✅ | API setup | Single hints |
| Search Console data | ✅ optional | ✅ optional, plus Analytics | Through other tools |
| Backlink analysis | ❌ | ✅ | Through other tools |
| Keyword volumes and map rankings | ❌ | ✅ with paid data services | Through other tools |
| PDF reports | ✅ | ✅ | Not documented |

<sub>As of 26 December 2026, from the published files of claude-seo 3.0.1, seo-audit 2.3.1, ai-seo 2.14.2 and schema 2.0.5. "Not documented" means not found there. Something wrong or outdated? Please open an issue.</sub>

**Choose claude-seo** for backlink data, map rankings or reports with paid data. **Choose marketingskills** for advice across all of marketing. **Choose SEO Autopilot** when you own a website and want this finished.

## What it cannot do

- **Promise rankings.** Nobody can.
- **Skip the waiting.** The work on your site is done after the run and your account steps. Indexing can take days to weeks, and reputation takes months.
- **Click in your accounts.** It guides you and checks the result.
- **Replace paid data.** Without a connected data source there are no search volumes, and it says so instead of guessing.

## Questions

**Can I get only a report?** Yes, with `/seo-autopilot report`, or as a PDF for clients with `/seo-autopilot pdf-report`. It has no overall score on purpose, because any weighting would be made up.

**Does it change my site without asking?** Not before you approve the plan. Publishing, DNS changes and anything sent to third parties get their own question.

**Does it work without the source code?** Yes. With a website builder you get finished texts and settings to paste. How far PageSpeed can rise then depends on the builder.

**What does it cost?** The skill is free and needs no paid service. It uses your agent's normal usage.

**Which sites is it made for?** Software, shops, local businesses, agencies, publishers, portfolios and open source, each with its own priorities.

**Does 100 in PageSpeed mean a top ranking?** No. Content and reputation matter more. Fast pages mainly keep your visitors.

## Contribute

Only the maintainer can open pull requests here, so that every change is checked and tested before it reaches your website.

**Found a bug or have an idea?** Please [open an issue](https://github.com/TheRaigeki/seo-autopilot/issues). An example page and the output of the script help most.

**Want your own version?** Fork it, the MIT license allows that. `npm test` runs the tests with small demo sites and local stand-ins for Google and IndexNow.

[MIT](LICENSE)
