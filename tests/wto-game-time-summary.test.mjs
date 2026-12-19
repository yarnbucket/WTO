import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);
const read=x=>fs.readFileSync(new URL(x,root),'utf8');
const context={};vm.createContext(context);vm.runInContext(read('wto-ui-lib.js'),context);
const summary=context.WTOUI.gameTimeSummary;
const archive=JSON.parse(read('wto-ex-week15-20261215.json'));
const research=JSON.parse(read('wto-game-time-research-2026.json')).games[0];
const game={id:'2026-W15-ATL-WAS',week:15,away:'ATL',home:'WAS',kickoff:'2026-12-20T13:00:00-05:00',status:'scheduled'};
const now=Date.parse('2026-12-19T23:25:00Z');
test('archived original score remains explicitly separate from current canonical projection',()=>{
 const x=summary(game,[],null,archive,null,now);
 assert.equal(x.projection.kind,'Archived original baseline');
 assert.equal(x.projection.away,19);assert.equal(x.projection.home,24);
 assert.equal(x.market.kind,'Archived market');assert.equal(x.ats,null);
});
test('researched snapshot is game-specific, pregame and does not overwrite original score',()=>{
 const x=summary(game,[],null,archive,null,now,research);
 assert.equal(x.projection.away,19);assert.equal(x.market.awayML,210);assert.equal(x.market.spread,-5.5);
 assert.equal(x.teams[0].record,'3–10');assert.equal(x.teams[1].recent,'4–1');
 assert.equal(x.research.tv,'FOX');assert.equal(x.ats,null);
 for(const patch of [{week:14},{away:'NYG'},{kickoff:'2026-12-20T14:00:00-05:00'},{captured_at:game.kickoff}]){
   assert.equal(summary(game,[],null,archive,null,now,{...research,...patch}).research,null);
 }
});
test('later or incorrect archives and revisions cannot leak into pregame read',()=>{
 assert.equal(summary(game,[],{generated_at:game.kickoff,independent_projection:archive.games[0].projection},{...archive,week:14},null,now).projection,null);
 assert.equal(summary(game,[],null,{...archive,games:[{...archive.games.find(g=>g.game_id===game.id),kickoff:'2026-12-20T14:00:00-05:00'}]},null,now).projection,null);
 assert.equal(summary(game,[],null,archive,null,Date.parse('2026-12-14')).projection,null);
});
test('prior result form excludes same-week, future and missing scores',()=>{
 const base={away:'ATL',home:'CLE',week:14,kickoff:'2026-12-13T13:00:00-05:00',status:'final',awayScore:13,homeScore:27};
 const x=summary(game,[{...base,id:'a'},{...base,id:'b',week:15},{...base,id:'c',kickoff:'2026-12-21'},{...base,id:'d',awayScore:null}],null,archive,null,now);
 assert.equal(x.teams[0].record,'0–1');assert.equal(x.teams[0].points,'13.0');
});
test('changed market never inherits stale ATS/total lean',()=>{
 const r={generated_at:'2026-12-19T17:00:00Z',independent_projection:{winner:'WAS',away_score:19,home_score:24},market_comparison:{favorite:'WAS',spread:-5.5,total:41.5,market_as_of:'2026-12-19T16:00:00Z',ats_lean:'ATL',total_lean:'OVER'}};
 const g={...game,favorite:'WAS',spread:-6,total:42,marketAsOf:'2026-12-19T22:00:00Z'};
 const x=summary(g,[],r,archive,null,now);assert.equal(x.market.spread,-6);assert.equal(x.ats,null);assert.equal(x.total,null);
});
test('started matchup cannot use mutable live ledger market',()=>{
 const x=summary({...game,status:'live',favorite:'ATL',spread:-7,total:55,marketAsOf:'2026-12-20T18:05:00Z'},[],null,archive,null,Date.parse('2026-12-20T19:00:00Z'),research);
 assert.equal(x.started,true);assert.equal(x.market.spread,-5.5);assert.equal(x.projection.home,24);
});
test('application integrates summary, preserves deep history and parses all scripts',()=>{
 const html=read('index.html');
 assert.ok(html.includes('gameTimeSummaryHtml(g,r,archive,research)'));
 assert.ok(html.includes('matchupArchiveSummary(g,g.history?.head_to_head||{})'));
 assert.ok(html.includes('Sources &amp; recent results'));
 for(const block of html.split('<script').slice(1).map(x=>x.slice(x.indexOf('>')+1,x.indexOf('</script>'))))assert.doesNotThrow(()=>new vm.Script(block));
});

test('quick read preserves low-confidence score directions without rewriting the archived comparison',()=>{
 const x=summary(game,[],null,archive,null,now,research);
 const read=context.WTOUI.gameTimeQuickRead(game,x);
 assert.equal(read.winner,'WAS');
 assert.equal(read.ats,'ATL +5.5 · slight');
 assert.equal(read.total,'Over 41.5 · slight');
 assert.equal(read.slight,true);
 assert.equal(x.ats,null);assert.equal(x.total,null);
 assert.match(read.form,/ATL 0–5.*WAS 4–1/);
});
test('quick read cannot turn stale or canonical no-edge comparisons into picks',()=>{
 const mismatch={...game,favorite:'WAS',spread:-6,total:42,marketAsOf:'2026-12-19T22:00:00Z'};
 const x=summary(mismatch,[],null,archive,null,now,research);
 assert.equal(context.WTOUI.gameTimeQuickRead(mismatch,x).ats,'Unverified');
 const read=context.WTOUI.gameTimeQuickRead(game,{...x,ats:'NO EDGE',total:'NO EDGE'});
 assert.equal(read.ats,'NO EDGE');assert.equal(read.total,'NO EDGE');
});
test('quick card renders before closed full details and retains the original research content',()=>{
 const html=read('index.html');
 const code=html.slice(html.indexOf('function gameTimeSummaryHtml'),html.indexOf('async function loadMatchupMore'));
 const ctx={WTOUI:context.WTOUI,data:{},safeText:v=>String(v??'').replaceAll('<','&lt;'),signed:v=>v>0?'+'+v:String(v),Date:class extends Date{static now(){return now}}};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 const rendered=ctx.gameTimeSummaryHtml({...game,time:'1:00 PM'},null,archive,research);
 const pos=rendered.indexOf('<details class="game-time-full">');
 assert.ok(pos>0);
 const quick=rendered.slice(0,pos),full=rendered.slice(pos);
 assert.match(quick,/ATL 19–24 WAS/);assert.match(quick,/ATL \+5\.5 · slight/);assert.match(quick,/Over 41\.5 · slight/);
 assert.doesNotMatch(quick,/Upside:|Sources &amp; recent results/);
 assert.match(full,/FULL GAME ANALYSIS/);assert.match(full,/Bijan Robinson/);assert.match(full,/Sources &amp; recent results/);
 assert.match(full,/No material score gap/);assert.doesNotMatch(rendered,/<details class="game-time-full" open/);
});
