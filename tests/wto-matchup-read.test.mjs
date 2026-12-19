import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const slip=fs.readFileSync(new URL('../wto-slip.js',import.meta.url),'utf8');
const code=html.slice(html.indexOf('function matchupPredictionHeader'),html.indexOf('function teamLeadersHtml'));
function setup(revision){const ctx={latestPregameInsight:()=>revision,safeText:v=>String(v??'').replaceAll('<','&lt;'),signed:v=>v>0?'+'+v:String(v),completedQuickReadHtml:()=>'<p>Verified outcome vs prediction</p>'};vm.createContext(ctx);vm.runInContext(code,ctx);return ctx}
const g={id:'x',away:'TB',home:'DAL',status:'scheduled'};
test('team read uses selected-team ranks, verified player upside and compact injury evidence',()=>{
 const game={...g,week:5,kickoff:'2026-10-08T20:15:00-04:00'};
 const c=setup({factor_summary:{quarterback:{detail:'Availability unresolved'}},team_reads:{DAL:{player_upside:'Verified Dallas player upside',keys_to_compete:'Protect the pocket',watch_out:'Run defense'}},matchup_ratings:{season:2026,through_week:4,verified_at:'2026-10-06T12:00:00Z',teams:{DAL:{passing_offense:4,rushing_offense:12,pass_defense:8,run_defense:9},TB:{passing_offense:10,rushing_offense:14,pass_defense:7,run_defense:20}}},injuries:[{team:'DAL',player:'Dallas player',position:'G',status:'Limited'},{team:'TB',player:'Other player',status:'Out'}],sources:[]});
 const home=c.teamOutcomeSummary(game,'DAL'),away=c.teamOutcomeSummary(game,'TB');
 assert.match(home,/DAL #4 passing offense vs\. TB #7 pass defense/);
 assert.match(home,/DAL #12 rushing offense vs\. TB #20 run defense/);
 assert.match(home,/Verified Dallas player upside/);assert.match(home,/Watch:<\/b> Run defense/);
 assert.match(home,/Dallas player · G · <strong><abbr title="Limited">LIM<\/abbr>/);
 assert.doesNotMatch(home,/Other player|Protect the pocket/);
 assert.match(away,/TB #10 passing offense vs\. DAL #8 pass defense/);
 assert.doesNotMatch(away,/Verified Dallas player upside|Dallas player|Player upside:/);
});
test('projected score appears inside More Insight rather than the matchup pick card',()=>{const c=setup({independent_projection:{winner:'DAL',win_probability:.702,away_score:24,home_score:30},confidence:'LOW',model_audit:{probability_calibrated:false}});assert.match(c.matchupPredictionHeader(g),/TB 24–30 DAL · LOW confidence/);assert.doesNotMatch(slip,/matchupPrediction(?:Header|Insight)\(g\)/);const start=html.indexOf('async function loadMatchupMore('),end=html.indexOf(String.fromCharCode(10)+'function ',start+1),loader=html.slice(start,end);assert.ok(loader.includes('matchupPredictionHeader(g)+matchupWhyHtml(g)'));assert.doesNotMatch(c.matchupPredictionHeader(g),/projection-bar|projection-chances|Trial estimates|Uncalibrated probabilities|Locks at kickoff/);assert.match(c.teamOutcomeSummary({...g,status:'final'},'TB'),/Verified outcome vs prediction/)});

test('why details load inside More Insight instead of the pick card',()=>{const start=html.indexOf('async function loadMatchupMore('),end=html.indexOf('\nfunction ',start+1),loader=html.slice(start,end);assert.ok(start>=0);assert.equal(slip.includes('${matchupWhyHtml(g)}'),false);assert.ok(loader.includes('panel.innerHTML=matchupPredictionHeader(g)+matchupWhyHtml(g)'))});

test('matchup team blocks omit the favorite star control',()=>{const start=html.indexOf('function team(t,score)'),end=html.indexOf(String.fromCharCode(10)+'const NFL_GROUP',start),source=html.slice(start,end);assert.ok(start>=0&&end>start);assert.doesNotMatch(source,/favorite-btn|data-favorite-team|★/)});
test('NFL schedule link follows the game season and selected week',()=>{const start=html.indexOf('function nflWeekScheduleLink'),end=html.indexOf(String.fromCharCode(10)+'function ',start+1),source=html.slice(start,end),ctx={};vm.createContext(ctx);vm.runInContext(source,ctx);const out=ctx.nflWeekScheduleLink({week:5,season:2026});assert.match(out,/NFL Schedules &amp; Scores · Week 5/);assert.ok(out.includes('https://www.nfl.com/schedules/2026/by-week/reg-5'))});
test('More Insight filters WTO consensus and shows a week-aware NFL schedule link',()=>{assert.match(html,/function isWtoConsensusSource/);assert.match(html,/function verifiedEvidenceLinks/);const start=html.indexOf('async function loadMatchupMore('),end=html.indexOf(String.fromCharCode(10)+'function ',start+1),loader=html.slice(start,end);assert.ok(loader.includes('${verifiedEvidenceLinks(r,g)}'));assert.ok(html.includes('.filter(x=>!isWtoConsensusSource(x))'));assert.ok(html.includes('return links+nflWeekScheduleLink(g)'));assert.ok(!loader.includes('(r?.sources||[]).map(x=>'));assert.ok(html.includes('!isWtoConsensusSource(x)'))});
test('inline application scripts stay syntactically valid',()=>{const blocks=html.split('<script').slice(1).map(x=>x.slice(x.indexOf('>')+1,x.indexOf('</script>')));for(const block of blocks)assert.doesNotThrow(()=>new vm.Script(block))});
test('startup opens weekly totals and keeps matchups available',()=>{assert.match(html,/<div class="summary-screen" id="summaryScreen">/);assert.match(html,/<div class="screen app-hidden" id="trackerScreen">/);assert.match(html,/function openSummary\(\)/)})
test('scheduled team blocks omit the empty dash placeholder',()=>{const start=html.indexOf('function teamNameParts'),end=html.indexOf(String.fromCharCode(10)+'const NFL_GROUP',start),source=html.slice(start,end),ctx={TEAM:{TB:['Tampa Bay Buccaneers','#c00','tb']},current:5,safeText:v=>String(v??'').replaceAll('<','&lt;'),logo:()=>'/logo.png'};vm.createContext(ctx);vm.runInContext(source,ctx);assert.doesNotMatch(ctx.team('TB',null),/—/);assert.match(ctx.team('TB',24),/Score · 24/)});
test('GAME action shares one row with More Insight on scheduled matchup cards',()=>{const start=html.indexOf('function card(g)'),end=html.indexOf(String.fromCharCode(10)+'function compactMatchupCard',start),source=html.slice(start,end);assert.ok(source.includes('<div class="matchup-insight-row">${matchupMoreInsightHtml(g)}<button class="game-action external"'));assert.ok(source.includes('>GAME &rarr;</button></div>'));assert.match(html,/\.matchup-insight-row\{[^}]*display:block/);assert.match(html,/\.matchup-insight-row\{[^}]*position:relative/);assert.match(html,/\.matchup-insight-row \.matchup-more\{[^}]*width:100%/);assert.match(html,/\.matchup-insight-row \.game-action\.external\{[^}]*position:absolute/)});
test('service worker registration presents a user-controlled update notice',async()=>{
 const start=html.lastIndexOf("if('serviceWorker' in navigator){",html.indexOf("navigator.serviceWorker.addEventListener('controllerchange'")),end=html.indexOf('\n\n\nlet data=',start);
 assert.ok(start>=0&&end>start);
 const worker=fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8');
 const version=worker.match(/^const CACHE = 'wto-shell-v(\d+)(?:-[\w-]+)?';/m)?.[1];assert.ok(version);
 const handlers={},serviceHandlers={},notifications=[],registered=[];let checks=0;
 const ctx={navigator:{serviceWorker:{addEventListener:(n,f)=>serviceHandlers[n]=f,register:async(url,options)=>{registered.push([url,options.updateViaCache]);return {update:async()=>{checks++}}}}},addEventListener:(n,f)=>handlers[n]=f,document:{hidden:false,addEventListener:(n,f)=>handlers[n]=f},showWtoUpdateNotice:x=>notifications.push(x),location:{reload:()=>assert.fail('must not reload automatically')}};
 vm.runInNewContext(html.slice(start,end),ctx);
 await handlers.load();assert.deepEqual(registered,[['./sw.js?v='+version,'none']]);
 serviceHandlers.controllerchange();assert.deepEqual(notifications,[true]);
 handlers.online();handlers.visibilitychange();assert.equal(checks,3);
});
test('team icon sits beside city and nickname stacked for every matchup',()=>{const start=html.indexOf('function teamNameParts'),end=html.indexOf(String.fromCharCode(10)+'const NFL_GROUP',start),source=html.slice(start,end),ctx={TEAM:{TB:['Tampa Bay Buccaneers','#c00','tb'],DAL:['Dallas Cowboys','#00c','dal']},current:5,safeText:v=>String(v??'').replaceAll('<','&lt;'),logo:()=>'/logo.png'};vm.createContext(ctx);vm.runInContext(source,ctx);assert.ok(ctx.team('TB',null).includes('<span class="team-city">Tampa Bay</span><span class="team-nickname">Buccaneers</span>'));assert.ok(ctx.team('DAL',null).includes('<span class="team-city">Dallas</span><span class="team-nickname">Cowboys</span>'));assert.match(html,/\.team-block\{[^}]*flex-direction:row/);assert.match(html,/\.team-block \.tname\{[^}]*flex-direction:column/)});
