import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const check=(ok,message)=>{if(!ok)throw Error(message)};
const score=n=>Number.isInteger(n)&&n>=0;
const time=s=>Date.parse(s);
const sides=(r,a,h)=>{
  const m=r.market, favorite=m.favorite, dog=favorite===r.away?r.home:r.away;
  const gap=(favorite===r.away?a-h:h-a)-Math.abs(m.spread);
  return {winner:a===h?null:a>h?r.away:r.home,
    ats:gap===0?'PUSH':gap>0?favorite+' -'+Math.abs(m.spread):dog+' +'+Math.abs(m.spread),
    total:a+h===m.total?'PUSH':a+h>m.total?'OVER':'UNDER'};
};
export function summarize(games,key){
  const count=x=>games.filter(g=>g.grades[key]===x).length;
  const wins=count('WIN'),losses=count('LOSS');
  return {wins,losses,pushes:count('PUSH'),no_picks:count('NO PICK'),pending:count('PENDING'),
    win_pct:wins+losses?Math.round(1000*wins/(wins+losses))/10:null};
}
export function gradeBoard(boardText,ledger,boardPath,asOf){
  const b=JSON.parse(boardText), captured=time(b.captured_at), market=time(b.market_as_of), now=time(asOf);
  check(b.schema_version===1&&b.season===ledger.season&&Number.isInteger(b.week)&&b.week>=1&&b.week<=18&&Array.isArray(b.games)&&b.games.length,'Invalid board');
  check(Number.isFinite(captured)&&Number.isFinite(market)&&Number.isFinite(now)&&market<=captured&&captured<=now,'Invalid capture time');
  const week=ledger.weeks.find(w=>w.week===b.week);
  check(week,'Missing ledger week');
  const byId=new Map(week.games.map(g=>[g.game_id,g])), seen=new Set();
  const sunday=week.games.filter(g=>g.kickoff_et?.startsWith(b.date));
  check(new Date(b.date+'T12:00:00Z').getUTCDay()===0&&sunday.length===b.games.length,'Not a complete Sunday board');
  const games=b.games.map(r=>{
    const g=byId.get(r.game_id), p=r.projection,m=r.market,d=r.direction,kick=time(r.kickoff);
    check(g&&!seen.has(r.game_id)&&g.away===r.away&&g.home===r.home&&time(g.kickoff_et)===kick&&g.kickoff_et.startsWith(b.date)&&captured<kick,'Unmatched or late board: '+r.game_id);
    seen.add(r.game_id);
    check(score(p.away_score)&&score(p.home_score)&&[r.away,r.home].includes(m.favorite)&&Number.isFinite(m.spread)&&m.spread<=0&&Number.isFinite(m.total)&&m.total>0,'Invalid prediction or market');
    const predicted=sides(r,p.away_score,p.home_score);
    check(predicted.winner===p.winner&&predicted.ats===d.spread&&predicted.total===d.total,'Direction mismatch: '+r.game_id);
    const final=g.status==='final';
    if(final)check(kick<now&&score(g.away_score)&&score(g.home_score)&&Array.isArray(g.result_sources)&&g.result_sources.some(s=>s.url)&&Number.isFinite(time(g.verified_at))&&time(g.verified_at)<=now,'Unverified final: '+r.game_id);
    const actual=final?sides(r,g.away_score,g.home_score):null;
    const calls={winner:p.winner,ats:d.spread,total:d.total};
    const grades=Object.fromEntries(Object.entries(calls).map(([key,call])=>[key,!call||call==='PUSH'?'NO PICK':!final?'PENDING':actual[key]===null||actual[key]==='PUSH'?'PUSH':call===actual[key]?'WIN':'LOSS']));
    return {game_id:r.game_id,calls,market:m,final:final?{away_score:g.away_score,home_score:g.home_score,verified_at:g.verified_at,result_sources:g.result_sources}:null,grades};
  });
  return {season:b.season,week:b.week,scope:'Sunday slate',date:b.date,board_path:boardPath,board_sha256:createHash('sha256').update(boardText).digest('hex'),board_captured_at:b.captured_at,graded_at:asOf,final_count:games.filter(g=>g.final).length,games_count:games.length,records:Object.fromEntries(['winner','ats','total'].map(k=>[k,summarize(games,k)])),games};
}
export function appendBoardAccuracy(archive,snapshot){
  check(archive.schema_version===1&&archive.season===snapshot.season&&Array.isArray(archive.snapshots),'Invalid archive');
  const old=archive.snapshots.filter(s=>s.week===snapshot.week).at(-1);
  if(old){
    check(old.board_sha256===snapshot.board_sha256&&old.board_path===snapshot.board_path,'Frozen board changed');
    check(time(snapshot.graded_at)>=time(old.graded_at),'Grading time went backwards');
    const next=new Map(snapshot.games.map(g=>[g.game_id,g]));
    for(const g of old.games)if(g.final)check(next.get(g.game_id)?.final,'Final score disappeared');
    const signature=s=>JSON.stringify(s.games.map(g=>[g.game_id,g.final?.away_score??null,g.final?.home_score??null,g.grades]));
    if(signature(old)===signature(snapshot))return archive;
    snapshot={...snapshot,revision_reason:old.games.some(g=>g.final&&(g.final.away_score!==next.get(g.game_id).final.away_score||g.final.home_score!==next.get(g.game_id).final.home_score))?'Verified final score correction':'New verified finals'};
  }
  return {...archive,snapshots:[...archive.snapshots,snapshot]};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [boardPath,ledgerPath,archivePath,asOf=new Date().toISOString()]=process.argv.slice(2);
  check(boardPath&&ledgerPath&&archivePath,'Usage: node scripts/wto-projection-board-accuracy.mjs BOARD LEDGER ARCHIVE [AS_OF]');
  const boardText=readFileSync(boardPath,'utf8'),ledger=JSON.parse(readFileSync(ledgerPath,'utf8'));
  const archive=existsSync(archivePath)?JSON.parse(readFileSync(archivePath,'utf8')):{schema_version:1,season:ledger.season,snapshots:[]};
  const next=appendBoardAccuracy(archive,gradeBoard(boardText,ledger,boardPath,asOf));
  if(next!==archive)writeFileSync(archivePath,JSON.stringify(next,null,2)+'\n');
  console.log(JSON.stringify(next.snapshots.at(-1).records));
}
