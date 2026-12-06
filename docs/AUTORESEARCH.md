# Repo Foundry Autoresearch

## Purpose

Repo Foundry uses a local-first research pipeline. Raw scout data stays in the private runtime, and only public-safe fields are compiled into the public site.

## Automation chain

Current rhythm:

1. Daily scout
2. Public compile
3. Public publish
4. Evening refresh
5. Weekly dossier refresh

## Current private data source

Preferred active source:

- the private internal runtime's `data` folder

Legacy compatibility source:

- the legacy private runtime's `data` folder

Repo Foundry should prefer the active internal runtime path and only fall back to legacy compatibility when needed.

## Public boundary

Allowed into `content/public/generated/site-data.json`:

- repo name
- public repo URL
- stars
- category
- tags
- summary
- why it matters
- potential use
- public-safe freshness and trend metadata

Not allowed:

- local paths
- session updates
- backlog ownership
- manager notes
- internal ops status
- database details

## Routed public news contract

The public build consumes `content/public/generated/news-feed-latest.json` directly for the news shelf.
It rejects the build when the feed's generated time, or its newest article when the list is not empty, is more than three days old. A fresh empty article list is valid. The compiled
site records the exact consumer path and source timestamps in `sourceProvenance.news`.

Run `node scripts/import-routed-feed.mjs /path/to/central/content/public/generated/news-feed-latest.json`
from the publisher checkout. The import accepts fresh repository updates from reviewed navigation
hosts and leaves the last snapshot in place if there are no publishable items or the export is
older than the committed snapshot. Validate, then commit only
`content/public/generated/news-feed-latest.json`. An authenticated push to main triggers the
standard Pages deployment, which generates both the news page and RSS from that snapshot.

`.github/workflows/routed-feed-freshness.yml` runs at 06:30 UTC and fails once the committed feed
is one day old, before the three-day gate. `npm run sync:news` refreshes the private local
`repo-news.json`.

Set the GitHub Actions repository variable `GOATCOUNTER_SITE_CODE` to the site's public GoatCounter
code to enable aggregate page views in Pages builds. Without the variable, the site makes no
GoatCounter requests. Keep individual page-view collection disabled in GoatCounter.

Run `npm run validate:public` before review. It proves the routed consumer, checks source age, builds
the site, and scans the output for local workspace, session, checkout, and database leakage.
