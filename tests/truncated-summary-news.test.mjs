import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { classifyArticle, isExcludedArticleTitle, tagEntries } from "../src/lib/article-relevance.mjs";
import { applyRoutedNewsFeed, compileRoutedNewsFeed } from "../src/lib/routed-news.mjs";
import { buildNewsPage } from "../src/templates/public.mjs";

const now = new Date("2026-12-29T22:00:00.000Z");
const date = "2026-12-29T05:00:00.000Z";
const title = "GLEE: A Unified Framework and Benchmark for Language-based Economic Environments";
const url = "https://arxiv.org/abs/2410.05254";

function fullFetchedSummary() {
  const prefix = "Large Language Models show significant potential in economic and strategic interactions. ".repeat(12);
  const suffix = " We introduce an open-source library for these environments.";
  const summary = `${prefix}${suffix}`;
  assert.ok(summary.length > 700, "fixture summary must exceed the stored 700-character slice");
  assert.ok(summary.indexOf("introduce") >= 700, "update word must sit after the stored slice");
  assert.ok(summary.indexOf("open-source") >= 700, "open-source phrase must sit after the stored slice");
  return summary;
}

function rssFromNews(news) {
  return news.map((item) => `<item><title>${item.title}</title><link>${item.url}</link></item>`).join("\n");
}

test("a story accepted on the full fetched summary still appears after the stored summary is truncated", () => {
  const summary = fullFetchedSummary();
  const fetched = { title, url, date, summary, metadata: ["cs.LG"] };

  assert.deepEqual(classifyArticle(fetched).tags, ["open_source", "repo_update"]);

  const [tagged] = tagEntries([fetched], { name: "arXiv cs.LG" });
  assert.equal(tagged.summary.length, 700);
  assert.deepEqual(tagged.tags, ["open_source", "repo_update"]);
  assert.deepEqual(classifyArticle(tagged).tags, []);

  const feed = {
    site: "Repo Foundry",
    generated: now.toISOString(),
    article_count: 1,
    articles: [tagged],
  };
  const compiled = compileRoutedNewsFeed(feed, { now });
  assert.equal(compiled.news.length, 1);
  assert.equal(compiled.news[0].url, url);
  assert.equal(compiled.news[0].title, title);
  assert.equal(compiled.provenance.consumedItems, 1);

  const siteData = JSON.parse(fs.readFileSync("content/public/generated/site-data.json", "utf8"));
  const compiledSite = applyRoutedNewsFeed(siteData, feed, { now });
  const html = buildNewsPage(compiledSite);
  assert.match(html, /GLEE: A Unified Framework and Benchmark for Language-based Economic Environments/);
  assert.match(html, /href="https:\/\/arxiv.org\/abs\/2410.05254"/);
  assert.doesNotMatch(html, /No public release items were returned after article relevance checks/);
  assert.match(rssFromNews(compiledSite.news), /https:\/\/arxiv.org\/abs\/2410.05254/);
});

test("compile of the committed routed feed does not invent stories and keeps stored truncated acceptances", () => {
  const feed = JSON.parse(fs.readFileSync("content/public/generated/news-feed-latest.json", "utf8"));
  const compileNow = new Date(feed.generated);
  const compiled = compileRoutedNewsFeed(feed, { now: compileNow, allowStale: true });
  const compiledUrls = new Set(compiled.news.map((item) => item.url));
  const storedUrls = new Set(feed.articles.map((article) => article.url));

  assert.equal(compiled.provenance.itemCount, feed.articles.length);
  assert.equal(compiled.provenance.consumedItems, compiled.news.length);
  assert.ok(compiled.news.length <= feed.articles.length);
  for (const item of compiled.news) {
    assert.equal(storedUrls.has(item.url), true, "compile must not invent a story absent from the committed feed");
  }

  for (const article of feed.articles) {
    const storedTags = Array.isArray(article.tags) ? article.tags : [];
    const truncatedAcceptance =
      String(article.summary || "").length >= 700 &&
      storedTags.includes("open_source") &&
      classifyArticle(article).tags.length === 0 &&
      !isExcludedArticleTitle(article.title);
    if (truncatedAcceptance) {
      assert.equal(compiledUrls.has(article.url), true, "a stored truncated acceptance must remain after compile");
    }
  }

  const siteData = JSON.parse(fs.readFileSync("content/public/generated/site-data.json", "utf8"));
  const compiledSite = applyRoutedNewsFeed(siteData, feed, { now: compileNow, allowStale: true });
  const html = buildNewsPage(compiledSite);
  const rss = rssFromNews(compiledSite.news);
  if (compiled.news.length === 0) {
    assert.match(html, /No public release items were returned after article relevance checks/);
    assert.equal(rss, "");
    return;
  }
  for (const item of compiled.news) {
    assert.equal(html.includes(item.url), true);
    assert.equal(rss.includes(item.url), true);
  }
});

test("stored open_source tags cannot keep a title that classifyArticle excludes", () => {
  const feed = {
    site: "Repo Foundry",
    generated: now.toISOString(),
    article_count: 1,
    articles: [{
      title: "Open-source library lawsuit update",
      url,
      source: "Example",
      date,
      summary: "x".repeat(700),
      tags: ["open_source", "repo_update"],
    }],
  };
  assert.deepEqual(classifyArticle(feed.articles[0]).tags, []);
  const compiled = compileRoutedNewsFeed(feed, { now });
  assert.equal(compiled.news.length, 0);
  assert.equal(compiled.provenance.consumedItems, 0);
});

test("stored-tag fallback keeps only classifier tags and only for a truncated summary", () => {
  const truncated = {
    site: "Repo Foundry",
    generated: now.toISOString(),
    article_count: 1,
    articles: [{
      title,
      url,
      source: "arXiv cs.LG",
      date,
      summary: "x".repeat(700),
      tags: ["open_source", "repo_update", "publisher_custom"],
    }],
  };
  const kept = compileRoutedNewsFeed(truncated, { now });
  assert.equal(kept.news.length, 1);
  assert.deepEqual(kept.news[0].tags, ["open_source", "repo_update"]);

  const untruncated = {
    ...truncated,
    articles: [{
      ...truncated.articles[0],
      summary: "Short stored summary without the classifying words.",
    }],
  };
  const dropped = compileRoutedNewsFeed(untruncated, { now });
  assert.equal(dropped.news.length, 0);
});
