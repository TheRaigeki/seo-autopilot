# Measuring and maintenance

## After two to four weeks

Run the checker (with the saved `--baseline`, if there is one) and PageSpeed against the live address first. Then go through the sources. With step A2 done, `scripts/search-console.mjs indexed` and `queries` answer the first two rows directly. Otherwise ask the user for an export or a screenshot.

| Source | Question | What to do |
|---|---|---|
| Search Console, Pages | How many submitted pages are indexed, and why not the others? | Technical reason: fix it. "Crawled" or "Discovered – currently not indexed": improve content, internal links and mentions |
| Search Console, Performance | Impressions for searches without the brand name? In which country? | Pages with impressions but few clicks: better title, answer, offer |
| Search Console, Generative AI performance | Shown in AI Overviews and AI Mode? With which pages? | Strengthen pages that almost fit. Check that **Search generative AI** is on "Include" |
| Bing Webmaster Tools, AI Performance | Which pages do Copilot and Bing cite, for which phrases? | Phrases without a fitting page are ideas for content |
| Search Console, Links | First external links? | If none, work on mentions |
| Bing Webmaster Tools | Sitemap read, pages indexed? | Follow the stated reasons |
| Analytics | Which pages bring signups, sales or bookings? | Build more of what works |

If many pages of a new domain stay unindexed without a technical reason, more pages will not help. Improve the existing ones and earn mentions.

## AI visibility, monthly (voluntary)

1. Set three questions customers really ask: "best … for …", "alternative to …", "… in [country]", "[brand] reviews". Keep them in `SEO.md` and do not change them, or the months cannot be compared.
2. Ask the same questions in the same assistants, in the target language, without a logged-in history.
3. Note: named or not, described correctly or not, which sources were cited.
4. A single answer is a sample, because answers vary. Look at the development over months.
5. Wrong description: correct it on the own site and in the cited sources.
6. Cited sources without the brand: new candidates for mentions.

Repeat the snapshot from `presence.md` every three months, with the same places and competitors, and compare.

## Maintenance

| Event | What to do |
|---|---|
| Price or feature changes | Website, structured data, all languages, comparisons, directories, preview image |
| Competitor changes | Read the source again, then update facts and date in all languages |
| New page | Title, description, internal links, sitemap, all languages or none |
| Page removed or moved | Permanent redirect to the closest match, otherwise 404 or 410. Update internal links |
| Rebrand, new headline | Definition sentence, structured data, preview image, profiles |
| New legal basis or standard | Check the affected pages and sources |
| Product interface changes | New screenshots |
| Relaunch | List all old URLs beforehand, map redirects, compare the number of indexed pages afterwards |
