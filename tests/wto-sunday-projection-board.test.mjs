import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root=new URL('../',import.meta.url);
const html=fs.readFileSync(new URL('index.html',root),'utf8');
const b=JSON.parse(fs.readFileSync(new URL('wto-sunday-projections-week15-20261219.json',root),'utf8'));
const archive=JSON.parse(fs.readFileSync(new URL('wto-ex-week15-20261215.json',root),'utf8'));
const games=b.games.map(r=>({id:r.game_id,away:r.away,home:r.home,kickoff:r.kickoff}));
const ctx={safeText:x=>String(x??'').replaceAll('<','&lt;')};
vm.createContext(ctx);vm.runInContext(html.slice(html.indexOf('let sundayProjectionBoard=null;'),html.indexOf('function renderExecutive(')),ctx);
test('complete Sunday board preserves all the original scores and two unselected rounded ties',()=>{
 assert.ok(ctx.validateSundayProjectionBoard(b,games));
 assert.equal(b.games.length,12);
 const ties=b.games.filter(x=>x.projection.winner===null);
 assert.deepEqual(ties.map(x=>x.projection.raw_lean),['NYG','MIN']);
 assert.ok(ties.every(x=>x.projection.away_score===20&&x.projection.home_score===20));
 for(const row of b.games.filter(x=>x.projection.winner)){
   const p=archive.games.find(x=>x.game_id===row.game_id).projection;
   assert.equal(row.projection.away_score,p.away_score);
   assert.equal(row.projection.home_score,p.home_score);
   assert.equal(row.projection.winner,p.winner);
 }
 assert.equal(b.games.filter(x=>x.direction.total==='OVER').length,10);
});
test('invalid identity, missing row, altered direction and post-kickoff capture fail closed',()=>{
 for(const edit of [x=>x.games.pop(),x=>x.games[0].away='NYG',x=>x.games[0].direction.spread='WAS -6',x=>x.captured_at='2026-12-20T18:00:00Z']){
   const c=structuredClone(b);edit(c);assert.equal(ctx.validateSundayProjectionBoard(c,games),null);
 }
});
test('board renders all twelve matchups and separates raw winner leans from official winner picks',()=>{
 const rendered=ctx.sundayBoardHtml(b);
 assert.match(rendered,/W15 SUNDAY PROJECTIONS · 12 GAMES/);
 assert.match(rendered,/NO PICK \(NYG lean\)/);assert.match(rendered,/NO PICK \(MIN lean\)/);
 assert.match(rendered,/JAX -3/);assert.match(rendered,/UNDER 47.5/);
 assert.equal((rendered.match(/<tr>/g)||[]).length,16);
 assert.match(rendered,/not live or graded picks/);
 assert.match(html,/sundayMatchupSnapshot\(g\)\+/);
 assert.match(html,/renderSundayProjectionBoard\(\)/);
});
test('weekly projection accuracy displays no percentage before graded results and compares weeks',()=>{
 const a=JSON.parse(fs.readFileSync(new URL('wto-projection-board-accuracy-2026.json',root),'utf8'));
 const season=JSON.parse(fs.readFileSync(new URL('ff26-nfl-lines-2026.json',root),'utf8'));
 const ledger=season.weeks.flatMap(w=>w.games.map(g=>({id:g.game_id,away:g.away,home:g.home,kickoff:g.kickoff_et})));
 const completed=ctx.projectionAccuracyHtml(a,ledger);
 assert.match(completed,/W16 <small>9\/9 final<\/small> · ATS/);
 assert.match(completed,/Season to date · ATS<\/b><\/td><td><b>42\.1%<\/b><small>8–11–1/);
 assert.match(completed,/Season to date · O\/U.*?47\.6%.*?<td>—<\/td>/);
 a.snapshots=[a.snapshots[0]];
 const pending=ctx.projectionAccuracyHtml(a);
 assert.match(pending,/WTO PROJECTION ACCURACY/);assert.match(pending,/10 pending · 2 no pick/);assert.match(pending,/12 pending/);assert.doesNotMatch(pending,/0\.0%/);
 const next=structuredClone(a.snapshots[0]);next.week=16;next.final_count=1;next.records.ats={wins:1,losses:0,pushes:0,pending:11,no_picks:0,win_pct:100};
 a.snapshots.push(next);
 const comparison=ctx.projectionAccuracyHtml(a);
 assert.match(comparison,/W16/);assert.match(comparison,/W15/);assert.match(comparison,/100\.0%/);
 next.records.ats.win_pct=99;assert.equal(ctx.projectionAccuracyHtml(a),'');
});
test('challenge compares only pregame matched picks; Vegas has no totals direction',()=>{
 const a=JSON.parse(fs.readFileSync(new URL('wto-projection-board-accuracy-2026.json',root),'utf8'));
 a.snapshots=[a.snapshots[0]];
 const s=a.snapshots[0],r=s.games[0];
 r.final={away_score:19,home_score:24};r.grades={winner:'WIN',ats:'WIN',total:'WIN'};
 const base={season:2026,week:15,game_id:r.game_id,saved_at:'2026-12-19T22:00:00Z'};
 const saved=[{...base,kind:'winner',side:'ATL'},{...base,kind:'spread',side:'ATL',line:6},{...base,kind:'total',side:'over',line:40.5}];
 const rows=ctx.projectionChallengeRows(a,games,saved);
 const w=rows[0].record;assert.equal(w.winner.vegas.wins,1);assert.equal(w.winner.wto.wins,1);assert.equal(w.winner.you.losses,1);
 assert.equal(w.ats.vegas.losses,1);assert.equal(w.ats.wto.wins,1);assert.equal(w.ats.you.wins,1);
 assert.equal(w.total.vegas.wins,0);assert.equal(w.total.you.wins,1);
 assert.equal(rows.at(-1).record.ats.matched,1);
 saved[1].line=7;assert.equal(ctx.projectionChallengeRows(a,games,saved)[0].record.ats.otherLine,1);
 saved[0].saved_at='2026-12-20T23:00:00Z';assert.equal(ctx.projectionChallengeRows(a,games,saved)[0].record.winner.matched,0);
 assert.match(ctx.projectionChallengeHtml(a,games,saved),/WTO VS. VEGAS VS. YOU/);
});

test('projection accuracy is hidden by default, toggle persists and preserves other local data',()=>{
 const a=JSON.parse(fs.readFileSync(new URL('wto-projection-board-accuracy-2026.json',root),'utf8'));
 const settings=new Map([['wto-weekly-slip-2026','[]']]);
 const node={hidden:true,innerHTML:'',dataset:{}};
 const button={pressed:null,classList:{toggle(key,on){button.on=on}},setAttribute(k,v){button.pressed=v}};
 const local={safeText:ctx.safeText,localStorage:{getItem:k=>settings.get(k)??null,setItem:(k,v)=>settings.set(k,v)},document:{getElementById:id=>id==='projectionAccuracy'?node:id==='projectionAccuracySwitch'?button:null},data:{15:games}};
 vm.createContext(local);vm.runInContext(html.slice(html.indexOf('let sundayProjectionBoard=null;'),html.indexOf('function renderExecutive(')),local);
 local.a=a;vm.runInContext('projectionAccuracyArchive=a',local);
 local.renderProjectionAccuracy();assert.equal(node.hidden,true);assert.equal(node.innerHTML,'');
 local.syncProjectionAccuracySetting();assert.equal(button.pressed,'false');
 local.toggleProjectionAccuracy();assert.equal(settings.get('wto-show-projection-accuracy'),'1');assert.equal(button.pressed,'true');assert.equal(node.hidden,false);assert.match(node.innerHTML,/WTO VS. VEGAS VS. YOU/);assert.match(node.innerHTML,/WTO PROJECTION ACCURACY/);
 local.toggleProjectionAccuracy();assert.equal(node.hidden,true);assert.equal(button.pressed,'false');assert.equal(settings.get('wto-weekly-slip-2026'),'[]');assert.equal(settings.get('wto-show-projection-accuracy'),'0');
 vm.runInContext('projectionAccuracyOptIn=null',local);assert.equal(local.projectionAccuracyEnabled(),false);
 settings.set('wto-show-projection-accuracy','1');assert.equal(local.projectionAccuracyEnabled(),true);
 assert.match(html,/id="projectionAccuracySwitch"/);assert.match(html,/syncSettings\(\);syncProjectionAccuracySetting\(\);/);
});
