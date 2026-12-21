import path from "node:path";
import { PRIVACY_UPDATED } from "../src/lib/privacy.mjs";
import { discoveryData } from "../src/lib/discovery.mjs";
import { SITE_URL, escapeHtml } from "../src/templates/layout.mjs";

import {
  buildAboutPage,
  buildPrivacyPage,
  buildContactPage,
  buildCodexPage,
  buildLaneDetailPage,
  buildLanesPage,
  buildNewsPage,
  buildPublicHome,
  buildRepoDetailPage,
  buildRepoDirectoryPage,
  buildTrendingPage,
  buildVisualisationsPage,
} from "../src/templates/public.mjs";
import { compilePublicSiteData } from "../src/lib/compile.mjs";
import { PUBLIC_DIST_ROOT, PUBLIC_GENERATED_ROOT, ROUTED_NEWS_PATH } from "../src/lib/constants.mjs";
import { copyDirectory, copyFile, ensureDir, readJson, removeDir, writeJson, writeText } from "../src/lib/io.mjs";
import { applyRoutedNewsFeed } from "../src/lib/routed-news.mjs";

const allowStaleRoutedNews = process.argv.includes(
  "--allow-stale-routed-news-for-boundary-scan",
);

async function writePage(relativePath, html) {
  const targetPath = path.join(PUBLIC_DIST_ROOT, relativePath);
  await writeText(targetPath, html);
}

const generatedPath = path.join(PUBLIC_GENERATED_ROOT, "site-data.json");
const generatedSiteData = await readJson(generatedPath, { repos: [] });
const routedNews = await readJson(ROUTED_NEWS_PATH, {
  generated: null,
  site: null,
  article_count: 0,
  articles: [],
});
const inputSiteData = generatedSiteData.repos?.length
  ? applyRoutedNewsFeed(generatedSiteData, routedNews, {
    allowStale: allowStaleRoutedNews,
  })
  : await compilePublicSiteData({
    allowStale: allowStaleRoutedNews,
  });

const siteData = discoveryData(inputSiteData);

await removeDir(PUBLIC_DIST_ROOT);
await ensureDir(PUBLIC_DIST_ROOT);
await ensureDir(path.join(PUBLIC_DIST_ROOT, "assets"));
await ensureDir(path.join(PUBLIC_DIST_ROOT, "data"));

await copyFile(path.join(process.cwd(), "src", "assets", "shared.css"), path.join(PUBLIC_DIST_ROOT, "assets", "shared.css"));
await copyFile(path.join(process.cwd(), "src", "assets", "tokens.css"), path.join(PUBLIC_DIST_ROOT, "assets", "tokens.css"));
await copyFile(path.join(process.cwd(), "src", "assets", "fonts.css"), path.join(PUBLIC_DIST_ROOT, "assets", "fonts.css"));
await copyDirectory(path.join(process.cwd(), "src", "assets", "fonts"), path.join(PUBLIC_DIST_ROOT, "assets", "fonts"));
await copyFile(path.join(process.cwd(), "src", "assets", "shell.js"), path.join(PUBLIC_DIST_ROOT, "assets", "shell.js"));
await copyFile(path.join(process.cwd(), "src", "assets", "favicon.svg"), path.join(PUBLIC_DIST_ROOT, "assets", "favicon.svg"));
await copyFile(path.join(process.cwd(), "src/assets/repo-claims.mjs"), path.join(PUBLIC_DIST_ROOT, "assets/repo-claims.mjs"));
await copyFile(path.join(process.cwd(), "src", "assets", "public-app.js"), path.join(PUBLIC_DIST_ROOT, "assets", "public-app.js"));
await copyFile(path.join(process.cwd(), "src/assets/og-card.png"), path.join(PUBLIC_DIST_ROOT, "assets/og-card.png"));
await writeText(path.join(PUBLIC_DIST_ROOT, ".nojekyll"), "");
const feedItems = siteData.news.map((item) => {
  const date = new Date(item.publishedAt);
  if (!Number.isFinite(date.getTime())) throw new Error("RSS item has an invalid publication date");
  return `<item><title>${escapeHtml(item.title)}</title><link>${escapeHtml(item.url)}</link><guid isPermaLink="false">${escapeHtml(item.url)}</guid><description>${escapeHtml(item.summary || item.title)}</description><pubDate>${date.toUTCString()}</pubDate></item>`;
}).join("\n");
await writeText(path.join(PUBLIC_DIST_ROOT, "feed.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Repo Foundry releases</title><link>${SITE_URL}/</link><description>Curated open-source release updates. Dates come from the source articles.</description><language>en-gb</language><atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml"/>${feedItems}</channel></rss>`);
await writeJson(path.join(PUBLIC_DIST_ROOT, "data", "source-provenance.json"), siteData.sourceProvenance);

await writePage("index.html", buildPublicHome(siteData, "./"));
await writePage(path.join("trending", "index.html"), buildTrendingPage(siteData, false, "../"));
await writePage(path.join("trending", "archive", "index.html"), buildTrendingPage(siteData, true, "../../"));
await writePage(path.join("repos", "index.html"), buildRepoDirectoryPage(siteData, false, "../"));
await writePage(path.join("repos", "archive", "index.html"), buildRepoDirectoryPage(siteData, true, "../../"));
await writePage(path.join("lanes", "index.html"), buildLanesPage(siteData, "../"));
await writePage(path.join("news", "index.html"), buildNewsPage(siteData, "../"));
await writePage(path.join("visualisations", "index.html"), buildVisualisationsPage(siteData, "../"));
await writePage(path.join("resources", "codex", "index.html"), buildCodexPage(siteData, "../../"));
await writePage(path.join("about", "index.html"), buildAboutPage(siteData, "../"));
await writePage(path.join("contact", "index.html"), buildContactPage(siteData, "../"));
await writePage(path.join("privacy", "index.html"), buildPrivacyPage(siteData, "../"));

for (const repo of siteData.repos) {
  await writePage(path.join("repos", repo.slug, "index.html"), buildRepoDetailPage(siteData, repo, "../../"));
}

for (const category of siteData.categories) {
  await writePage(path.join("lanes", category.id, "index.html"), buildLaneDetailPage(siteData, category, "../../"));
}

await writePage("404.html", buildPublicHome(siteData, `${SITE_URL}/`).replace('name="robots" content="index,follow"', 'name="robots" content="noindex,follow"'));

const publicRoutes = [
  "",
  "trending/",
  "trending/archive/",
  "repos/",
  "repos/archive/",
  "lanes/",
  "news/",
  "visualisations/",
  "resources/codex/",
  "about/",
  "contact/",
  "privacy/",
  ...siteData.repos.map((repo) => `repos/${repo.slug}/`),
  ...siteData.categories.map((category) => `lanes/${category.id}/`),
];

const siteUrl = SITE_URL;
const defaultLastmod = new Date(siteData.generatedAt || Date.now()).toISOString().slice(0, 10);
const newsLastmod = new Date(siteData.contentModifiedAt || siteData.generatedAt || Date.now()).toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${publicRoutes
  .map((route) => {
    const lastmod = route === "privacy/" ? PRIVACY_UPDATED : route === "" || route === "news/" ? newsLastmod : defaultLastmod;
    return `  <url><loc>${siteUrl}/${route}</loc><lastmod>${lastmod}</lastmod></url>`;
  })
  .join("\n")}
</urlset>
`;

await writeText(path.join(PUBLIC_DIST_ROOT, "sitemap.xml"), sitemap);
await writeText(
  path.join(PUBLIC_DIST_ROOT, "robots.txt"),
  `User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Claude-User
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: anthropic-ai
Allow: /

Sitemap: ${siteUrl}/sitemap.xml
`,
);
await writeText(
  path.join(PUBLIC_DIST_ROOT, "llms.txt"),
  `# Repo Foundry

Repo Foundry is a public-safe discovery surface for high-signal open-source repositories, release updates, lane maps, snapshots, and Codex-adjacent resources.

## Start Here
- [Home](${siteUrl}/): public front door and current signal summary.
- [Trending](${siteUrl}/trending/): repository additions ordered by their original date; stars are a snapshot.
- [Repository directory](${siteUrl}/repos/): public repo dossiers and archive routes.

## Main Sections
- [Lanes](${siteUrl}/lanes/): topic and category maps.
- [News](${siteUrl}/news/): release and ecosystem update feed.
- [Visualisations](${siteUrl}/visualisations/): public-safe charts and snapshots.
- [Codex resources](${siteUrl}/resources/codex/): Codex-adjacent references and public resources.
- [About](${siteUrl}/about/): scope, public/private boundary, and editorial posture.
- [Privacy notice](${siteUrl}/privacy/): hosting, external resources, storage and UK GDPR rights.

- [RSS releases](${siteUrl}/feed.xml): source-dated release updates.

## Agent Notes
- Private operational records and coordination material are excluded from this public build.
- Treat repository scores, ranks, stars, and release rows as snapshot data tied to the public build timestamp.
- Prefer links on individual dossiers before repeating repository claims.
`,
);

const { inspectPrivacyHosts } = await import("./check-privacy-hosts.mjs");
const privacyCheck = await inspectPrivacyHosts(PUBLIC_DIST_ROOT);
if (privacyCheck.errors.length) throw new Error("Privacy host check failed: " + privacyCheck.errors.join("; "));
console.log(`Built public site into ${PUBLIC_DIST_ROOT}`);
