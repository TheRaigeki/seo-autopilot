# Steps only the user can do

Pick what applies, put it in this order, fill in every value, and give one step at a time in the format from SKILL.md. Verify each one yourself where the table says so.

| Step | For whom | You verify with |
|---|---|---|
| 0. Publish the site, if the user deploys | everyone without a deployment by you | checker against the live address |
| A. Google Search Console | everyone | `dig +short TXT example.com`, or `curl` for the meta tag |
| A2. Search Console access for the agent (optional) | regular checks, many pages | `search-console.mjs sites` |
| B. Bing Webmaster Tools | everyone | `curl` for the meta tag, or `dig` for the DNS record |
| C. Business profile | only businesses that meet customers in person (first step once the site is live) | compare name, address and phone with the site |
| C2. Merchant Center | online shops | the feed, and the status the user reports |
| D. Tests with real accounts and devices | everyone with a signup, purchase or download | the user's report |
| E. Directories and mentions | everyone, from week one | open the published entry |
| F. IndexNow | shops, publishers, sites that change often | HTTP status of the submission |
| G. Other search engines | depends on the market | as the provider describes |

## A. Google Search Console

1. Open `https://search.google.com/search-console` and sign in with the account that should own the data in the long term.
2. Choose **Domain** and enter the domain without `https://`. This covers all subdomains and protocols. No access to DNS: choose **URL prefix** and verify with a meta tag or file, which you (the agent) put into the site.
3. Copy the TXT record and add it at the DNS provider. Give the matching path for the detected provider: type `TXT`, value as copied, and the name that fits the property: `@` or empty for `example.com`, `shop` for `shop.example.com`. A name that is already a CNAME cannot carry a TXT record; then create the property for the root domain instead, or use **URL prefix**. It is an additional record; existing TXT records stay, and so does this one, permanently.
4. Check with `dig` that the record is visible, then let the user click **Verify**. DNS can take minutes to hours.
5. Open **Sitemaps**, enter the sitemap address and submit. It stays valid when pages are added.
6. Under **Settings**, look at **Search generative AI**. "Include" is the default and is needed to appear in AI Overviews and AI Mode.
7. Inspect the five to ten most important URLs and click **Request indexing**. List those URLs, ready to copy. There is a daily limit. It speeds things up but is not required.

## A2. Search Console access for the agent (optional)

Worth about ten clicks if the user wants regular checks or has many pages. Afterwards you submit sitemaps, check indexing and read search queries yourself.

1. Open `https://console.cloud.google.com`, create a project, for example `seo`.
2. Under **APIs & Services**, **Library**, enable **Google Search Console API**.
3. Under **IAM & Admin**, **Service Accounts**, create an account. It needs no role in the project.
4. Open the account, **Keys**, **Add key**, **JSON**. Save the file outside the project, for example `~/.config/seo-autopilot/key.json`, readable only by the user. It must never go into the repository or the chat.
5. In Search Console, **Settings**, **Users and permissions**, add the service account's address. **Full** is needed to submit sitemaps, **Restricted** is enough to read.

```bash
export GOOGLE_APPLICATION_CREDENTIALS=~/.config/seo-autopilot/key.json
node <skill>/scripts/search-console.mjs sites
node <skill>/scripts/search-console.mjs submit-sitemap sc-domain:example.com https://example.com/sitemap.xml
node <skill>/scripts/search-console.mjs indexed sc-domain:example.com https://example.com/sitemap.xml
node <skill>/scripts/search-console.mjs queries sc-domain:example.com --brand example
```

Submitting is GO, reading is DO. There is no API for **Request indexing** of normal pages. Google's Indexing API is meant only for job postings and livestreams, so do not use it as a shortcut.

## B. Bing Webmaster Tools

Other products draw on Bing's index, Microsoft Copilot among them.

1. Open `https://www.bing.com/webmasters` and sign in.
2. Import the site from Google Search Console (the quickest way once A is done), or add it and verify through DNS, meta tag or file. If the user picks the meta tag, you add it to every page and keep it there.
3. Submit the sitemap.
4. Open **AI Performance**. It shows how often Copilot and Bing's AI answers cite the site, which pages, and the phrases behind them. Empty at the start is normal.
5. Inspect important URLs. New pages may show warnings for days or weeks. First rule out technical causes: status code, `noindex`, robots.txt, firewall.

## C. Business profiles

Decide first whether one is allowed. For Google, the question is not whether it is a company but whether it **meets customers in person** during its stated hours, at its own place or at theirs.

| Case | Business profile |
|---|---|
| Restaurant, practice, salon, shop with a counter | Yes, with address |
| Trade, cleaning, agency or consultant that visits customers | Yes, as a service-area business with the address hidden |
| SaaS, app, online shop, agency that works only by phone or video | No: online-only businesses are excluded |
| Personal site, portfolio, blog, open source, artist, brand | No |
| Rented mailing address or virtual office without own operation | No |

Not allowed: do not recommend it, give no instructions, and do not call it a gap. Say in one sentence why, if the user asks. Unclear: ask, do not guess. The rules of Bing Places and Apple differ in detail, so look them up; without personal contact, do not recommend them either.

- **Allowed:** Google Business Profile, Bing Places, Apple Business. Prepare everything to paste: name exactly as on the sign, category, description, services, opening hours, link, photo list. If a name must stay private, recommend a business account, and say what verification may show (the video must not contain documents or nameplates).
- **C2, online shops:** Google Merchant Center and Microsoft Merchant Center with a correct product feed. You build and validate the feed.
- **Everyone else:** one or two official profiles that are really maintained. Add their links to `sameAs` once they exist.

## D. Tests with real accounts and devices

Purchase or signup with a real account, downloads opened in the original programs, scans and payments on a real phone, and how a shared link looks in the messenger the user uses. Give a checklist with the exact addresses.

## F. IndexNow (optional)

Reports new and changed URLs to the participating engines (see `facts.md`; Google is not one of them). `scripts/indexnow.mjs key <public-folder>` creates the key file, which is public by design. After publishing, `indexnow.mjs send <key> <sitemap-url> --since <date>` lists the changed pages and sends them with `--yes`. It needs honest `lastmod` dates. Sending is GO, the rest is DO. If the user wants it with every release, add the command to the deployment.

## G. Other search engines

Depending on the market: Naver for South Korea, Yandex for Russian-speaking markets, Baidu for China, Seznam for the Czech Republic.

## Removing something from results

`noindex` or 404/410 is the permanent solution. For speed, **Removals** in Search Console hides a URL for about six months. Keep the permanent measure in place.
