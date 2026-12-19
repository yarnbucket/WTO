import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {projectMatchup} from '../scripts/wto-points-model.mjs';
const ledger=JSON.parse(fs.readFileSync(new URL('../ff26-nfl-lines-2026.json',import.meta.url)));
const insights=JSON.parse(fs.readFileSync(new URL('../wto-game-insights-2026.json',import.meta.url)));
const games=ledger.weeks.filter(w=>w.week<=4).flatMap(w=>w.games).filter(g=>g.status==='final');
const matchup=ledger.weeks.find(w=>w.week===5).games[0];
test('independent projection is unchanged by spread total and favorite',()=>{
 assert.deepEqual(projectMatchup(matchup,games),projectMatchup({...matchup,market_favorite:matchup.away,market_spread:-30,market_total:99},games));
});
test('opponent model uses only other opponent games for strength adjustment',()=>{
 const rows=[{game_id:'ab',away:'A',home:'B',away_score:21,home_score:14},{game_id:'ac',away:'A',home:'C',away_score:21,home_score:14},{game_id:'bd',away:'B',home:'D',away_score:35,home_score:7},{game_id:'cd',away:'C',home:'D',away_score:35,home_score:7}];
 const r=projectMatchup({away:'A',home:'D'},rows);
 assert.deepEqual(r.away.opponents,['B','C']);assert.ok(Number.isFinite(r.away.offense));assert.equal(r.away.count,2);
});
test('all Week 5 games preserve baseline and append a distinct audited revision',()=>{
 for(const e of insights.weeks.find(w=>w.week===5).games){assert.ok(e.revisions.length>=2);const r=e.revisions.at(-1);assert.equal(r.revision_type,'evidence_revision');assert.equal(r.model_audit.market_used_as_input,false);assert.equal(r.model_audit.probability_calibrated,false);assert.ok(r.what_changed);assert.ok(r.why_changed);}
});
test('Week 4 reviews grade original pregame predictions and remain retrospective',()=>{
 const w=insights.weeks.find(w=>w.week===4),finals=ledger.weeks.find(w=>w.week===4).games;
 assert.equal(w.games.length,finals.length);
 for(const e of w.games){
  const g=finals.find(g=>g.game_id===e.game_id),p=e.postgame_evaluation,review=e.postgame_review,r=e.revisions.find(r=>r.revision_id===review.prediction_revision_id);
  assert.equal(review.analysis_type,'retrospective');assert.ok(Date.parse(r.generated_at)<Date.parse(g.kickoff_et));
  assert.equal(p.prediction_revision_id,r.revision_id);
  // Independently derive results from one complete closing pair, otherwise the recorded grading pair.
  const close=g.closing_favorite&&g.closing_spread!=null&&g.closing_total!=null;
  const f=close?g.closing_favorite:g.grading_favorite,s=close?g.closing_spread:g.grading_spread,t=close?g.closing_total:g.grading_total;
  assert.ok([g.away,g.home].includes(f)&&Number.isFinite(s)&&Number.isFinite(t),g.game_id);
  const dog=f===g.away?g.home:g.away,margin=(f===g.away?g.away_score-g.home_score:g.home_score-g.away_score)+s;
  const ats=margin===0?'PUSH':margin>0?f:dog,pts=g.away_score+g.home_score,total=pts===t?'PUSH':pts>t?'OVER':'UNDER';
  const atsCorrect=ats==='PUSH'||r.market_comparison.ats_lean==='NO EDGE'?null:r.market_comparison.ats_lean===ats;
  const totalCorrect=total==='PUSH'||r.market_comparison.total_lean==='NO EDGE'?null:r.market_comparison.total_lean===total;
  assert.equal(p.ats_result,ats,g.game_id);assert.equal(p.total_result,total,g.game_id);
  assert.equal(p.ats_correct,atsCorrect,g.game_id);assert.equal(p.total_correct,totalCorrect,g.game_id);
  assert.equal(review.bullets.final,`${g.away} ${g.away_score}–${g.home_score} ${g.home} · ATS ${ats} · ${total}`,g.game_id);
  assert.ok(review.bullets.weakness_exposed.includes('WTO projected'),g.game_id);
 }
 for(const id of ['2026-W04-GB-TB','2026-W04-LAR-PHI','2026-W04-TEN-BAL']){
  const e=w.games.find(g=>g.game_id===id);
  assert.ok(e.postgame_evaluation_snapshots.length>=1,id);
  assert.ok(e.postgame_review_snapshots.some(x=>x.prediction_revision_id===e.postgame_review.prediction_revision_id),id);
  assert.ok(e.postgame_review.correction?.ledger_blob_sha,id);
 }
});
