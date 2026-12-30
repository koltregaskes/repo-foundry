import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { classifyArticle, tagEntries } from "../src/lib/article-relevance.mjs";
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

test("the committed routed feed story remains on the public news page and RSS after compile", () => {
  const feed = JSON.parse(fs.readFileSync("content/public/generated/news-feed-latest.json", "utf8"));
  const committed = feed.articles.find((article) => article.url === url);
  assert.ok(committed, "committed feed must still contain the accepted GLEE article");
  assert.equal(committed.summary.length, 700);
  assert.deepEqual(committed.tags, ["open_source", "repo_update"]);
  assert.deepEqual(classifyArticle(committed).tags, []);

  const compiled = compileRoutedNewsFeed(feed, { now, allowStale: true });
  assert.equal(compiled.news.some((item) => item.url === url), true);
  assert.equal(compiled.provenance.consumedItems, compiled.news.length);

  const siteData = JSON.parse(fs.readFileSync("content/public/generated/site-data.json", "utf8"));
  const compiledSite = applyRoutedNewsFeed(siteData, feed, { now, allowStale: true });
  const html = buildNewsPage(compiledSite);
  assert.match(html, /GLEE: A Unified Framework and Benchmark for Language-based Economic Environments/);
  assert.doesNotMatch(html, /No public release items were returned after article relevance checks/);
  assert.match(rssFromNews(compiledSite.news), /https:\/\/arxiv.org\/abs\/2410.05254/);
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
