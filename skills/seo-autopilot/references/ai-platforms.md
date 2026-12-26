# AI platforms

A checklist for you, not a chapter for the user. The owner wants to be visible in all of them and does not care which measure serves which.

Most of the work is the same for all of them: pages that can be read without JavaScript, clear answers, content nobody else has, and real mentions elsewhere (`content.md`, `presence.md`). This file covers only what differs. Do the shared part first, because it carries every row below.

Three things decide whether an assistant can name a site: its crawler gets in, the page is in the index it searches, and the brand is described well enough to be chosen. The first two can be checked. The third takes time, and nobody can promise it.

## What to check per platform

| Platform | Must be allowed | Index behind it | Specific step | Where the result shows |
|---|---|---|---|---|
| Google AI Overviews, AI Mode | `Googlebot` | Google Search: the page must be indexed and allowed to show a snippet | Search Console, **Settings**, **Search generative AI** on "Include". No `nosnippet` or `max-snippet:0` on important pages | Search Console, Generative AI performance report |
| Gemini app | `Googlebot`; `Google-Extended` also controls grounding there | Google Search | Same as above | Ask the fixed questions |
| ChatGPT | `OAI-SearchBot`, `ChatGPT-User` | Not settled: outside tests point to an own index plus several providers | Be indexed in Google **and** Bing instead of betting on one | Analytics: referrer or `utm_source` with `chatgpt.com` |
| Perplexity | `PerplexityBot` | Own index | Let its bots through the firewall as well, with the published IP ranges | Ask the fixed questions, analytics referrer |
| Claude | `Claude-SearchBot`, `Claude-User` | Own crawler for search quality; outside tests also point to Brave | Search the brand on `search.brave.com` too | Ask the fixed questions, analytics referrer |
| Copilot, Bing answers | `Bingbot` | Bing | Bing Webmaster Tools, IndexNow for frequent changes. Businesses that meet customers in person: Bing Places | Bing Webmaster Tools, AI Performance: citations and the phrases behind them |

`GPTBot` and `ClaudeBot` are for training. Blocking them does not remove a site from ChatGPT search or Claude's search. Never tell the user it does.

## How to use it

Go through every row and note for yourself:

- **Access:** from the checker, robots.txt and the live answer to the user agent.
- **Index:** known only from Search Console and Bing Webmaster Tools. A web search that finds the site is a hint; one that does not find it proves nothing. Without access write "unknown".
- **Named today:** only from answers somebody really collected. Otherwise "not measured".
- **Next step:** the one action that helps most there, or "nothing specific".

Then put every action into the one list of measures, merged and sorted by benefit like all others. An action that serves several platforms appears once. Do not show a table per platform. In the plan or report, "Visibility in AI assistants" is two to four sentences: whether all of them get in, any exception by name, and what is unknown. Name a platform in a measure only where the user has to act in it, such as Bing Webmaster Tools.

No points or percentages per platform: there is no public basis for them.

## Claims you will meet, and what to do with them

| Claim | Position |
|---|---|
| "Passages of 134 to 167 words get cited" | No ideal length. Google says so explicitly, and no other provider publishes one |
| "2,000 words for ChatGPT" | Same |
| "You need `llms.txt`, `speakable` or special markup" | Google ignores such files, and no provider named here documents a benefit for its search |
| "x % of citations come from Reddit or Wikipedia" | Differs widely by study, month and question. Good for ideas, not as a target |
| "YouTube mentions correlate with AI visibility" | True in a large study, but it is a correlation: known brands have more videos. Suggest video only if the user will keep doing it |
