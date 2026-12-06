import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {buildNewsPage} from '../src/templates/public.mjs';
const data=JSON.parse(fs.readFileSync('content/public/generated/site-data.json','utf8'));const snapshot={generatedAt:'2026-11-12T05:00:00.000Z',newestItemAt:'2026-11-11T22:00:00.000Z',itemCount:0};
test('empty feed honestly names its source snapshot without rebuild instructions',()=>{const html=buildNewsPage({...data,news:[],sourceProvenance:{...data.sourceProvenance,news:snapshot}});assert.match(html,/datetime="2026-11-12T05:00:00.000Z"/);assert.match(html,/No public release items were returned/i);assert.match(html,/12 November 2026 at 05:00 GMT/);assert.doesNotMatch(html,/Run the release sync|repopulate this page/i);});
test('publication age stays tied to source timestamps, not metadata rebuild time',()=>{const html=buildNewsPage({...data,generatedAt:'2026-11-14T00:00:00Z',news:[{title:'Example release',publishedAt:snapshot.newestItemAt}],sourceProvenance:{news:{...snapshot,itemCount:1}}});assert.match(html,/datetime="2026-11-11T22:00:00.000Z"/);assert.match(html,/Source snapshot/);});

test("summer publication timestamps use British Summer Time", () => {
  const time = "2026-07-01T23:30:00.000Z";
  const html = buildNewsPage({
    ...data,
    news: [{ title: "July release", publishedAt: time }],
    sourceProvenance: { news: { generatedAt: time } },
  });
  assert.match(html, /datetime="2026-07-01T23:30:00.000Z">2 July 2026 at 00:30 BST/);
});
