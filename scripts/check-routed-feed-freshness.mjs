import {compileRoutedNewsFeed} from '../src/lib/routed-news.mjs';
/**
 * Fails once the committed routed feed is a day old.
 *
 * The public build still refuses the feed at three days. This check runs on
 * a schedule so a missed refresh is visible before that gate. The Mac publisher
 * imports and commits the central export.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const FEED_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "content",
  "public",
  "generated",
  "news-feed-latest.json",
);
export const WARN_AFTER_DAYS = 1;
export const HARD_MAX_DAYS = 3;
export const MISSING_SOURCE =
  "The Mac publisher imports the central Repo Foundry news export and commits the public snapshot.";

export function assessRoutedFeedFreshness(feed, now = new Date()) {
  const {news, provenance}=compileRoutedNewsFeed(feed,{now,maxAgeDays:HARD_MAX_DAYS,allowStale:true});
  const generatedMs=new Date(provenance.generatedAt).getTime();
  const newestMs = news.length ? Date.parse(news[0].publishedAt) : generatedMs;
  const degraded = Boolean(provenance.acquisition && provenance.acquisition.status !== "healthy");
  const ageDays=Math.max(new Date(now)-generatedMs,new Date(now)-newestMs)/86400000;
  return {...provenance,ageDays,warn:ageDays>=WARN_AFTER_DAYS || degraded || !news.length,hardFail:ageDays>HARD_MAX_DAYS || degraded || !news.length};
}

export function formatReport(assessment) {
  return [
    `Routed feed is ${assessment.ageDays.toFixed(1)} days old (generated ${assessment.generatedAt}, newest item ${assessment.newestItemAt ?? 'none (empty source)'}, ${assessment.consumedItems} public updates).`,
    `This check fails at ${WARN_AFTER_DAYS} day so a missed refresh is visible before the ${HARD_MAX_DAYS}-day build gate.`,
    `Missing source: ${MISSING_SOURCE}`,
  ].join(" ");
}

function main() {
  const feed = JSON.parse(fs.readFileSync(FEED_PATH, "utf8"));
  const assessment = assessRoutedFeedFreshness(feed);
  const report = formatReport(assessment);
  if (assessment.warn) {
    console.error(`::error title=Routed feed freshness or coverage failed::${report}`);
    process.exitCode = 1;
    return;
  }
  console.log(report);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    main();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`::error title=Routed feed check failed::${message}`);
    process.exitCode = 1;
  }
}
