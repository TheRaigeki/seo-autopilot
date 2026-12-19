# What applies to which site

| Site type | Pages that usually pay off | Structured data | Extra focus |
|---|---|---|---|
| SaaS, app | Features, use cases, comparisons, alternatives, integrations, pricing, free tool | SoftwareApplication, Organization, WebSite | Review platforms, software directories |
| Agency, freelancer, B2B service | Services, industries served, real case studies, prices or ranges | Organization or ProfessionalService, Service | Industry directories, partners, talks |
| Local business | Services, locations with real content, menu or price list, booking | LocalBusiness subtype, only if it really fits (Restaurant, Dentist), otherwise plain LocalBusiness | Google Business Profile, reviews, maps, identical contact data everywhere |
| Online shop | Categories, products, buying guides, size and shipping information | Product, Offer, BreadcrumbList | Merchant Center, filter and duplicate URLs, variants |
| Publisher, blog | Topic hubs, articles, author pages | Article, Person | Original reporting, authorship, updates |
| Portfolio, personal brand | Work samples, about, speaking | Person, ProfilePage | Consistent profiles across platforms |
| Open source, developer tool | Docs, quick start, examples, comparisons | SoftwareSourceCode or SoftwareApplication | Repository, package registry, Q&A sites |
| Association, non-profit, event | Offer, dates, participation, donations | Organization, Event | Partners, local press, event calendars |

Health, law and finance: stricter rules on advertising and confidentiality apply, and content needs named, qualified authors. Say so in the plan.

## Type-specific traps

- **Local business:** for most of them the Google Business Profile brings more than the website. Make it the first GUIDE step once the site is live, because Google needs a phone number or a website. A subtype must match the offer: a workshop that sells no bikes is not a `BikeStore`. Name, address and phone must match the site character by character.
- **Shop:** filter and sort URLs create endless duplicates. Point their canonical to the category and do not link them for crawlers. Keep sold-out products online if they return; redirect to the closest match if they do not.
- **SaaS:** the app itself belongs behind a login and on `noindex`. Check public share links, generated PDFs and attachments too.
- **Relaunch:** list all old URLs before anything is switched off (old sitemap, Search Console, server logs, web archive), map each to its closest match, redirect permanently, and compare the number of indexed pages afterwards.
- **Small site:** the technical base, Search Console and Bing, plus the few pages it really needs are a complete first round. Say so instead of inventing more work.
