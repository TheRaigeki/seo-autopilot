# Hosting and domain

Detect first: deployment files, response headers (`server`, `x-vercel-id`, `cf-ray`, `x-nf-request-id`), `dig NS example.com`. Ask only what stays open: where hosted, who manages DNS, whether a CDN or bot protection sits in front, how the site is published.

## What has to be true everywhere

| Requirement | How to check |
|---|---|
| HTTPS with a valid certificate on every domain in use | `curl -I https://…` |
| `http` redirects permanently (301 or 308) to `https` | checker, live |
| `www` and non-`www`: one redirects permanently to the other, path kept | checker, live |
| Additional domains redirect permanently with the path kept | test a subpage |
| Preview and staging addresses are protected or `noindex` | open the address |
| Unknown paths return 404 | checker, live |
| Compression and caching active | checker, response headers |
| Crawlers not blocked by the network layer | checker as a hint; firewall log, Search Console or Bing inspection as proof |
| Build-time variables set for the build | page source shows verification tags and analytics |
| Mail records untouched (MX, SPF, DKIM, DMARC) | compare `dig MX` and `dig TXT` before and after |

Google treats 301 and 308 as permanent. With 302, 303 and 307 the old address can stay in results.

## Where it is usually set

Check the provider's current documentation before changing files or giving click paths.

| Platform | Redirects and HTTPS | Headers, caching, 404 |
|---|---|---|
| Website builder | Domain settings, redirect manager | Mostly automatic, little control |
| WordPress | Address setting, server configuration or plugin | Caching plugin, server, theme |
| Vercel, Netlify, Cloudflare Pages | Domain settings plus a configuration file in the project | Configuration file or header rules |
| GitHub Pages | Pages settings, `CNAME` file; server redirects and own headers are limited | `404.html` |
| Coolify, Dokploy, CapRover | Domain fields of the app and the built-in proxy (Traefik, Caddy, nginx) | Web server inside the container |
| Own server | nginx, Apache or Caddy configuration; certificate through ACME | Same configuration |
| Shared hosting with Apache | Hosting panel and `.htaccess` | `.htaccess` |
| CDN in front | Redirect rules and SSL mode; avoid loops with the origin | Cache rules, bot settings |

## Typical traps

- **Self-hosted container platforms:** the port must match the one the web server listens on, build variables must be marked as available during the build, and redirects set by the proxy are often temporary (302) by default. The fix is usually a setting or label on the proxy, not in the app.
- **nginx:** headers from an outer block are dropped in any block that sets its own `add_header`. Test headers on the error page and on static files too.
- **CDN:** "flexible" SSL together with an HTTPS redirect at the origin causes a loop.
- **Cloudflare:** may add its own block to robots.txt and stop AI crawlers at the edge. See `technical.md`, robots.txt.
- **Single-page fallback** (`try_files … /index.html`, catch-all rewrite) turns every unknown path into a soft 404.

Changes in the repository are DO. Changes on a server, in a dashboard or in DNS are GO or GUIDE: name the exact setting, the old and new value, and how to undo it.
