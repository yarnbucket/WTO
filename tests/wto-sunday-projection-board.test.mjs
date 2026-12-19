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
