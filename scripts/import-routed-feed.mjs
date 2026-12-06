import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { ROUTED_NEWS_PATH } from "../src/lib/constants.mjs";
import { NAVIGATION_HOSTS } from "../src/lib/privacy.mjs";
import { assertRoutedNewsFeed, compileRoutedNewsFeed } from "../src/lib/routed-news.mjs";

const [source] = process.argv.slice(2);
if (!source) throw new Error("Usage: node scripts/import-routed-feed.mjs <central news-feed-latest.json>");

const input = JSON.parse(await fs.readFile(source, "utf8"));
assertRoutedNewsFeed(input);

const articles = input.articles
  .filter(({ url }) => {
    const link = new URL(url);
    return link.protocol === "https:" && !link.username && !link.password &&
      NAVIGATION_HOSTS.includes(link.hostname);
  })
  .map(({ title, url, source, date, summary }) => ({ title, url, source, date, summary }));
const { news } = compileRoutedNewsFeed({ ...input, articles, article_count: articles.length });
const byUrl = new Map(articles.map(article => [new URL(article.url).href, article]));
const publishable = [...new Set(news.map(({ url }) => url))].map(url => {
  const article = byUrl.get(url);
  if (!/\/releases?\//i.test(new URL(url).pathname)) return article;
  const repository = new URL(url).pathname.split("/").slice(1, 3).join("/");
  return { ...article, summary: `Read the upstream release notes for ${repository}.` };
});
const feed = { site: input.site, generated: input.generated, article_count: publishable.length, articles: publishable };
if (!publishable.length) throw new Error("Central export has no publishable repository updates.");

assertRoutedNewsFeed(feed);

const previous = JSON.parse(await fs.readFile(ROUTED_NEWS_PATH, "utf8"));
if (Date.parse(previous.generated) > Date.parse(feed.generated)) {
  throw new Error("Central export is older than the committed snapshot.");
}

const pending = `${ROUTED_NEWS_PATH}.${randomUUID()}.tmp`;
try {
  await fs.writeFile(pending, JSON.stringify(feed, null, 2) + "\n", { flag: "wx" });
  await fs.rename(pending, ROUTED_NEWS_PATH);
} finally {
  await fs.rm(pending, { force: true });
}
console.log(`Imported ${news.length} publishable repository updates from the central export.`);
