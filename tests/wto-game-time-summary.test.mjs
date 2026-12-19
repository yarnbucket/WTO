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
test('quick read recomputes score directions against validated new line without rewriting canonical no-edge assessment',()=>{
 const mismatch={...game,favorite:'WAS',spread:-6,total:42,marketAsOf:'2026-12-19T22:00:00Z'};
 const x=summary(mismatch,[],null,archive,null,now,research);
 assert.equal(context.WTOUI.gameTimeQuickRead(mismatch,x).ats,'ATL +6 · slight');
 const read=context.WTOUI.gameTimeQuickRead(game,{...x,ats:'NO EDGE',total:'NO EDGE'});
 assert.equal(read.ats,'ATL +6 · slight');assert.equal(read.total,'Over 42 · slight');assert.equal(read.assessment,'ATS NO EDGE · Total NO EDGE');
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
 const headings=['Matchup:', 'History','ATL pros','ATL cons','WAS pros','WAS cons','Recent win upside','Bottom line'];
 let prev=-1;for(const heading of headings){const at=full.indexOf(heading);assert.ok(at>prev,heading+' must be in order');prev=at;}
 assert.match(full,/Injury report/);assert.match(full,/Expert comparison/);assert.doesNotMatch(full,/class="game-time-teams"/);
});

test('Chicago Buffalo projected 28–25 produces ATS push and under 56.5, not NO EDGE',()=>{
 const g={away:'CHI',home:'BUF'};
 const x={projection:{away:25,home:28,winner:'BUF'},market:{favorite:'BUF',spread:-3,total:56.5},ats:'NO EDGE',total:'NO EDGE'};
 const v=context.WTOUI.gameTimeQuickRead(g,x);
 assert.equal(v.winner,'BUF');assert.equal(v.ats,'Push (BUF -3)');assert.equal(v.total,'Under 56.5');
 assert.equal(v.assessment,'ATS NO EDGE · Total NO EDGE');
});
test('underdog wins outright, away favorite cover, total push and missing evidence',()=>{
 const g={away:'CHI',home:'BUF'};
 const x={projection:{away:24,home:20,winner:'CHI'},market:{favorite:'BUF',spread:-3,total:44}};
 const a=context.WTOUI.gameTimeQuickRead(g,x);
 assert.equal(a.winner,'CHI');assert.equal(a.ats,'CHI +3');assert.equal(a.total,'Push 44');
 const b=context.WTOUI.gameTimeQuickRead(g,{...x,market:{favorite:'CHI',spread:-2,total:43}});
 assert.equal(b.ats,'CHI -2 · slight');assert.equal(b.total,'Over 43 · slight');
 const c=context.WTOUI.gameTimeQuickRead(g,{...x,market:null});
 assert.equal(c.winner,'CHI');assert.equal(c.ats,'Unverified');assert.equal(c.total,'Unverified');
 const d=context.WTOUI.gameTimeQuickRead(g,{market:x.market});
 assert.equal(d.winner,'Unverified');assert.equal(d.ats,'Unverified');assert.equal(d.total,'Unverified');
});

test('narrative details support up to four explicit evidence bullets and preserve full injury rows',()=>{
 const revision={generated_at:'2026-12-19T17:00:00Z',team_reads:{ATL:{pros:['One','Two','Three','Four','Five','Unverified claim'],cons:['Risk A','Risk B'],keys_to_compete:'Maintain possession.'}},injuries:[1,2,3].map(n=>({team:'ATL',player:'Player '+n,reported_status:'Questionable',verified_at:'2026-12-19T16:00:00Z',source_url:'https://www.nfl.com/injuries/'}))};
 const x=summary(game,[],revision,archive,null,now);
 assert.equal(x.teams[0].pros.length,4);assert.equal(x.teams[0].cons.length,2);assert.equal(x.teams[0].injuryDetails.length,3);
});
