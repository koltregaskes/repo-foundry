import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { repositoryClaims } from '../src/assets/repo-claims.mjs';
import { discoveryData } from '../src/lib/discovery.mjs';
import { refreshPublicRepoMetadata } from '../src/lib/public-repo-refresh.mjs';
import { buildRepoDetailPage, buildRepoDirectoryPage, buildPublicHome } from '../src/templates/public.mjs';
const now = new Date('2026-11-16T12:00:00Z');
test('archived is always historical, including stale and missing check dates', () => {
  for (const metadataCheckedAt of [null, '2026-01-01', '2026-11-16']) assert.match(repositoryClaims({archived:true,metadataCheckedAt},now).status,/Archived repository/);
  assert.equal(repositoryClaims({},now).checked,"");
  assert.equal(repositoryClaims({archived:false,metadataCheckedAt:'2027-01-01'},now).status, "");
  assert.equal(repositoryClaims({editorialReviewedAt:'2027-01-01'},now).editorial, "");
  assert.match(repositoryClaims({archived:false,metadataCheckedAt:'2026-01-01'},now).status,/stale/);
  assert.match(repositoryClaims({archived:false,metadataCheckedAt:'2026-11-16',pushedAt:'2025-01-01'},now).status,/Inactive snapshot/);
});
test('refresh records only allowlisted upstream evidence and never reviews editorial text', async () => {
 const repo={name:'a/b',slug:'a-b',repoUrl:'https://github.com/a/b',summary:'Old editorial',licenseUrl:'https://api.github.com/licenses/mit',editorialReviewedAt:'2026-01-01'};
 const {siteData}=await refreshPublicRepoMetadata({repos:[repo]},async()=>({full_name:'a/b',html_url:repo.repoUrl,stargazers_count:7,archived:true,pushed_at:'2026-01-02T00:00:00Z',description:'Raw <text>',license:{spdx_id:'MIT',url:'https://api.github.com/licenses/mit'},secretExtra:'never'}),{now});
 const next=siteData.repos[0]; assert.equal(next.archived,true);assert.equal(next.metadataCheckedAt,now.toISOString());assert.equal(next.editorialReviewedAt,repo.editorialReviewedAt);assert.equal(next.summary,repo.summary);assert.equal(next.upstreamDescription,'Raw <text>');assert.equal(next.licenseSpdx,'MIT');assert.equal(next.secretExtra,undefined);assert.equal(next.licenseUrl,undefined);
});
test('static dossier, cards, home and browser cards keep archive and check qualifiers',()=>{
 const data=JSON.parse(fs.readFileSync('content/public/generated/site-data.json','utf8'));
 const baseline = data.repos.find(repo => repo.name === 'daytonaio/daytona');
 const source = fs.readFileSync('src/assets/public-app.js', 'utf8').replace(/^import .*;\n/, '');
 const context = vm.createContext({repositoryClaims, document:{getElementById:()=>null, baseURI:'https://example.com/'}, URL});
 vm.runInContext(source, context);

 for (const metadataCheckedAt of [null, new Date().toISOString()]) {
   const repo = {
     ...baseline,
     archived: true,
     metadataCheckedAt,
     licenseSpdx: metadataCheckedAt ? 'MIT' : null,
     licenseUrl: 'https://api.github.com/licenses/mit',
   };
   const dossier = buildRepoDetailPage(data, repo);
   assert.match(dossier, /Archived repository/);
   assert.equal(dossier.includes('Reported licence: MIT'), Boolean(metadataCheckedAt));
   assert.doesNotMatch(dossier, /Reported licence: unverified|Review date: unverified/);
   assert.doesNotMatch(dossier, /api\.github\.com/);
   assert.match(buildPublicHome({...data, repos:[repo], featured:[repo]}), /Archived repository/);
   const publicData = discoveryData({...data, repos:[repo]});
   assert.equal(publicData.repos[0].licenseUrl, undefined);
   const checkedDate = metadataCheckedAt ? new Intl.DateTimeFormat('en-GB', {
     day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London',
   }).format(new Date(metadataCheckedAt)) : 'unverified';
   const expectedCheck = 'Metadata checked: '+checkedDate;
   assert.equal(buildRepoDirectoryPage(publicData, true).includes(expectedCheck), Boolean(metadataCheckedAt));
   context.repo = repo;
   const card = vm.runInContext('repoCard(repo)', context);
   assert.match(card, /Archived repository/);
   assert.match(card, /Identity and stars checked:/);
   assert.equal(card.includes(expectedCheck), Boolean(metadataCheckedAt));
 }
});
