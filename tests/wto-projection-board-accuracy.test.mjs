import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gradeBoard,appendBoardAccuracy} from '../scripts/wto-projection-board-accuracy.mjs';
const path='wto-sunday-projections-week15-20261219.json';
const raw=readFileSync(new URL('../'+path,import.meta.url),'utf8'), board=JSON.parse(raw);
const pre='2026-12-19T23:59:00Z', post='2026-12-21T05:00:00Z';
const ledger=()=>({season:2026,weeks:[{week:15,games:board.games.map(r=>({game_id:r.game_id,kickoff_et:r.kickoff,away:r.away,home:r.home,status:'scheduled'}))}]});
const grade=(l,asOf=post,b=raw)=>gradeBoard(b,l,path,asOf);
const final=(l,i,a,h)=>Object.assign(l.weeks[0].games[i],{status:'final',away_score:a,home_score:h,verified_at:'2026-12-21T04:00:00Z',result_sources:[{url:'https://example.com/final'}],closing_spread:-20,closing_total:100});
test('initial 10 winner calls and 12 market calls pending; no fabricated 0%',()=>{
 const s=grade(ledger(),pre);
 assert.deepEqual(s.records.winner,{wins:0,losses:0,pushes:0,no_picks:2,pending:10,win_pct:null});
 assert.equal(s.records.ats.pending,12);assert.equal(s.records.total.pending,12);
});
test('frozen ATS and total are independent of winner and later ledger odds',()=>{
 const l=ledger();final(l,0,19,24);
 const s=grade(l);
 assert.deepEqual(s.games[0].grades,{winner:'WIN',ats:'WIN',total:'WIN'});
 final(l,0,14,20);
 assert.deepEqual(grade(l).games[0].grades,{winner:'WIN',ats:'PUSH',total:'LOSS'});
 final(l,0,7,31);
 assert.deepEqual(grade(l).games[0].grades,{winner:'WIN',ats:'LOSS',total:'LOSS'});
 final(l,0,31,7);
 assert.deepEqual(grade(l).games[0].grades,{winner:'LOSS',ats:'WIN',total:'LOSS'});
});
test('tie is a winner push, projected tie is no pick; pending excluded',()=>{
 const l=ledger();final(l,0,20,20);
 const idx=board.games.findIndex(g=>g.projection.winner===null);final(l,idx,30,10);
 const s=grade(l);assert.equal(s.games[0].grades.winner,'PUSH');assert.equal(s.games[idx].grades.winner,'NO PICK');assert.equal(s.records.winner.win_pct,null);
});
test('archive is append-only, idempotent, rejects edited boards and regressing finals',()=>{
 const l=ledger();const first=grade(l,pre);let a=appendBoardAccuracy({schema_version:1,season:2026,snapshots:[]},first);
 assert.equal(appendBoardAccuracy(a,grade(l)),a);
 final(l,0,19,24);const next=appendBoardAccuracy(a,grade(l));
 assert.equal(next.snapshots.length,2);assert.equal(next.snapshots[0].final_count,0);assert.equal(next.snapshots[1].records.ats.win_pct,100);
 assert.throws(()=>appendBoardAccuracy(next,grade(ledger())),/disappeared/);
 assert.throws(()=>appendBoardAccuracy(next,grade(l,post,raw+' ')),/Frozen board changed/);
 final(l,0,19,25);assert.equal(appendBoardAccuracy(next,grade(l)).snapshots.at(-1).revision_reason,'Verified final score correction');
});
test('invalid schedule, postkickoff capture, missing evidence rejected',()=>{
 let l=ledger();l.weeks[0].games[0].away='BAD';assert.throws(()=>grade(l),/Unmatched/);
 l=ledger();assert.throws(()=>grade(l,post,JSON.stringify({...board,captured_at:post})),/late board/);
 final(l,0,19,24);delete l.weeks[0].games[0].result_sources;assert.throws(()=>grade(l),/Unverified final/);
});
