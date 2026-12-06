import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  HARD_MAX_DAYS,
  MISSING_SOURCE,
  WARN_AFTER_DAYS,
  assessRoutedFeedFreshness,
  formatReport,
} from "../scripts/check-routed-feed-freshness.mjs";

const now = new Date("2026-10-26T06:30:00.000Z");

function feedAt(iso) {
  return {
    generated: iso,
    acquisition:{status:'healthy',attempted:1,succeeded:1,failed:0,sources:[{id:'fixture',name:'Fixture',required:false,outcome:'success',attemptedAt:iso,lastSuccessAt:iso}]},
    site: "Repo Foundry",
    article_count: 1,
    articles: [{ title: "Example v1.0 release", url: "https://github.com/example/example/releases/tag/v1.0", date: iso }],
  };
}

test("a feed younger than one day does not warn", () => {
  const generated = new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString();
  const assessment = assessRoutedFeedFreshness(feedAt(generated), now);

  assert.equal(assessment.warn, false);
  assert.equal(assessment.hardFail, false);
  assert.ok(assessment.ageDays < WARN_AFTER_DAYS);
});


test("the fresh central export needs no per-source acquisition record", () => {
  const { acquisition, ...feed } = feedAt(now.toISOString());
  const assessment = assessRoutedFeedFreshness(feed, now);
  assert.equal(assessment.warn, false);
  assert.equal(assessment.hardFail, false);
});

test('a fresh empty feed fails freshness', () => {
  const generated = new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString()
  const assessment = assessRoutedFeedFreshness({
    ...feedAt(generated),
    article_count: 0,
    articles: [],
    acquisition:{status:'healthy',attempted:1,succeeded:1,failed:0,sources:[{id:'fixture',name:'Fixture',required:false,outcome:'success',attemptedAt:generated,lastSuccessAt:generated}]},
  }, now)

  assert.equal(assessment.warn, true)
  assert.equal(assessment.hardFail, true)
  assert.equal(assessment.newestItemAt, null)
})

test("a one-day-old feed warns before the three-day build gate", () => {
  const generated = new Date(now.getTime() - WARN_AFTER_DAYS * 86_400_000).toISOString();
  const assessment = assessRoutedFeedFreshness(feedAt(generated), now);

  assert.equal(assessment.warn, true);
  assert.equal(assessment.hardFail, false);
  assert.ok(assessment.ageDays < HARD_MAX_DAYS);
  assert.match(formatReport(assessment), /Missing source: The Mac publisher/);
  assert.match(MISSING_SOURCE, /central Repo Foundry news export/);
});

test("the scheduled workflow runs this check every day", () => {
  const workflow = fs.readFileSync(
    new URL("../.github/workflows/routed-feed-freshness.yml", import.meta.url),
    "utf8",
  );

  assert.match(workflow, /cron: '30 6 \* \* \*'/);
  assert.match(workflow, /node scripts\/check-routed-feed-freshness\.mjs/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.doesNotMatch(workflow, /contents: write/);
});

test('future source timestamps cannot pass the daily canary',()=>{assert.throws(()=>assessRoutedFeedFreshness(feedAt('2026-10-27T00:00:00Z'),now),/future/);});
test('mismatched source counts cannot pass the daily canary',()=>{assert.throws(()=>assessRoutedFeedFreshness({...feedAt(now.toISOString()),article_count:2},now),/article_count/);});
