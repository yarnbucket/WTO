(function(root){
  const number=value=>value==null||value===''?null:Number(value);
  const upper=value=>String(value??'').trim().toUpperCase();

  function latestMarket(game){
    if(!game)return {label:'Unavailable',favorite:null,spread:null,total:null,provider:null,market_as_of:null};
    const closeFavorite=game.closingFavorite??game.closing_favorite;
    const closeSpread=game.closingSpread??game.closing_spread;
    const closeTotal=game.closingTotal??game.closing_total;
    const explicitClose=closeFavorite&&closeSpread!=null&&closeTotal!=null;
    const scheduled=game.status!=='final';
    const favorite=explicitClose?closeFavorite:(scheduled?(game.marketFavorite??game.market_favorite??game.favorite??null):(game.gradingFavorite??game.grading_favorite??game.favorite??null));
    const spread=explicitClose?closeSpread:(scheduled?(game.marketSpread??game.market_spread??game.spread??null):(game.gradingSpread??game.grading_spread??game.spread??null));
    const total=explicitClose?closeTotal:(scheduled?(game.marketTotal??game.market_total??game.total??null):(game.gradingTotal??game.grading_total??game.total??null));
    const available=favorite&&spread!=null&&total!=null;
    const result={
      favorite:favorite??null,
      spread:spread??null,
      total:total??null,
      provider:explicitClose?(game.closingProvider??game.closing_provider??null):(scheduled?(game.priceProvider??game.price_provider??null):(game.gradingProvider??game.grading_provider??game.priceProvider??game.price_provider??null)),
      market_as_of:explicitClose?(game.closingMarketAsOf??game.closing_market_as_of??null):(scheduled?(game.marketAsOf??game.market_as_of??null):(game.gradingMarketAsOf??game.grading_market_as_of??game.marketAsOf??game.market_as_of??null))
    };
    Object.defineProperty(result,'label',{value:explicitClose?'Closing':available?'Last Verified':'Unavailable',enumerable:false});
    return result;
  }

  function marketOutcome(game,market=latestMarket(game)){
    const awayScore=number(game?.awayScore??game?.away_score),homeScore=number(game?.homeScore??game?.home_score),spread=number(market?.spread),total=number(market?.total),favorite=market?.favorite;
    if((game?.status&&game.status!=='final')||awayScore==null||homeScore==null)return {ats_result:null,total_result:null,combined_points:null};
    const combined=awayScore+homeScore;
    let ats=null;
    if(favorite&&spread!=null&&(favorite===game.away||favorite===game.home)){
      const favoriteScore=favorite===game.away?awayScore:homeScore,opponentScore=favorite===game.away?homeScore:awayScore,adjusted=favoriteScore+spread;
      ats=adjusted===opponentScore?'PUSH':adjusted>opponentScore?favorite:(favorite===game.away?game.home:game.away);
    }
    const totalResult=total==null?null:combined===total?'PUSH':combined>total?'OVER':'UNDER';
    return {ats_result:ats??game.ats??game.ats_winner??null,total_result:totalResult??game.ou??game.total_result??null,combined_points:combined};
  }

  function evaluatePredictionOutcome(game,revision,names={}){
    const projection=revision?.independent_projection;
    const generated=Date.parse(revision?.generated_at??'');
    const kickoff=Date.parse(game?.kickoff??game?.kickoff_et??'');
    if(!projection||(game?.status&&game.status!=='final')||(revision?.generated_at&&!Number.isFinite(generated))||(Number.isFinite(kickoff)&&Number.isFinite(generated)&&generated>=kickoff))return null;
    const awayScore=number(game.awayScore??game.away_score),homeScore=number(game.homeScore??game.home_score);
    if(awayScore==null||homeScore==null)return null;
    const winner=awayScore===homeScore?'TIE':awayScore>homeScore?game.away:game.home;
    const outcome=marketOutcome(game),atsResult=upper(outcome.ats_result),totalResult=upper(outcome.total_result);
    const atsLean=upper(revision.market_comparison?.ats_lean)||'NO EDGE';
    const totalLean=upper(revision.market_comparison?.total_lean)||'NO EDGE';
    const scored=(lean,result)=>lean==='NO EDGE'||!result||result==='PUSH'?null:lean===result;
    const winnerCorrect=upper(projection.winner)==='NO EDGE'?null:projection.winner===winner;
    const atsCorrect=scored(atsLean,atsResult),totalCorrect=scored(totalLean,totalResult);
    const scoredResults=[winnerCorrect,atsCorrect,totalCorrect].filter(value=>value!==null),hits=scoredResults.filter(Boolean).length;
    const verdict=scoredResults.length&&hits===scoredResults.length&&winnerCorrect!==null?'ACCURATE':hits>0?'PARTIALLY ACCURATE':'MISSED';
    const projectedScore=`${game.away} ${projection.away_score}–${projection.home_score} ${game.home}`,finalScore=`${game.away} ${awayScore}–${homeScore} ${game.home}`;
    const scoreError=Math.abs(awayScore-number(projection.away_score))+Math.abs(homeScore-number(projection.home_score));
    const name=team=>names[team]||team;
    const winnerSentence=winnerCorrect===null?`${name(winner)} won ${homeScore}–${awayScore} after WTO recorded no straight-up edge at ${projection.away_score}–${projection.home_score}.`:`${name(winner)} won ${homeScore}–${awayScore} after WTO projected ${name(projection.winner)} ${projection.away_score}–${projection.home_score}.`;
    const atsSentence=atsCorrect===null?'the ATS call was not scored':`the ${atsLean} ATS lean ${atsCorrect?'hit':'missed'}`;
    const totalSentence=totalCorrect===null?'the total call was not scored':`the ${totalLean[0]+totalLean.slice(1).toLowerCase()} lean ${totalCorrect?'hit':'missed'}`;
    const summary=`${winnerSentence} ${winnerCorrect===null?'The straight-up call was not scored':`The straight-up call ${winnerCorrect?'hit':'missed'}`}, ${atsSentence}, and ${totalSentence}. The final score differed from the projection by ${scoreError} combined team points.`;
    return {
      verdict,
      winner_correct:winnerCorrect,
      ats_correct:atsCorrect,
      total_correct:totalCorrect,
      winner,
      ats_result:atsResult||null,
      total_result:totalResult||null,
      prediction_revision_id:revision.revision_id??null,
      projected_score:projectedScore,
      final_score:finalScore,
      score_error:scoreError,
      summary
    };
  }

  function selectOutcomeSummary(game,result){
    const stored=String(game?.postgameSummary??game?.postgame_summary??'').trim();
    return stored||String(result?.summary??'').trim();
  }

  function weatherView(revision){
    const weather=revision?.factor_summary?.weather;
    if(!weather)return {visible:false,stage:'unavailable',effect:'unavailable',text:'Weather unavailable'};
    const stage=weather.forecast_stage??'unavailable',effect=weather.effect??'neutral';
    if(stage==='controlled_environment')return {visible:false,stage,effect,text:'Indoor · Low impact'};
    const detail=String(weather.detail??'Weather unavailable').trim(),material=effect!=='neutral'&&(stage==='game_day'||stage==='early_forecast');
    return {visible:material,stage,effect,text:stage==='early_forecast'&&material?`Early forecast · ${detail}`:detail};
  }

  function compactRead(game,revision){
    const projection=revision?.independent_projection,market=revision?.market_comparison??{},factors=revision?.factor_summary??{};
    if(!projection)return {edge:'Insufficient evidence',game_script:null,watch:null,confidence:'UNAVAILABLE'};
    const script=projection.projected_total>=49?'High-scoring look':projection.projected_total<=41?'Defensive game':'Balanced game';
    return {
      edge:`${projection.winner} edge`,
      game_script:script,
      watch:factors.primary_risk??factors.matchup??null,
      confidence:upper(revision.confidence)||'UNAVAILABLE',
      ats:market.ats_lean??'NO EDGE',
      total:market.total_lean??'NO EDGE'
    };
  }

  function pickSummary(game,picks={},advancedPicks={}){
    const winner=picks?.[game?.id]??null,advanced=advancedPicks?.[game?.id]??{};
    const ats=advanced.ats??null,total=advanced.total??null;
    return {winner,ats,total,saved:Boolean(winner||ats||total)};
  }

  function postgameBullets(game,review,grade){
    const stored=review?.bullets??{};
    const ordered=['final','why_winner_won','matchup_coaching_edge','player_rising','weakness_exposed','carry_forward'];
    const items=ordered.filter(key=>String(stored[key]??'').trim()).map(key=>({key,text:String(stored[key]).trim()}));
    if(items.length)return items.slice(0,6);
    if(game?.status!=='final')return [];
    const awayScore=game.awayScore??game.away_score,homeScore=game.homeScore??game.home_score;
    const outcome=marketOutcome(game),ats=upper(outcome.ats_result)||'PENDING',total=upper(outcome.total_result)||'PENDING';
    const final=`${game.away} ${awayScore}–${homeScore} ${game.home} · ATS ${ats} · ${total}`;
    const bullets=[{key:'final',text:final}];
    if(grade){
      bullets.push({key:'prediction_comparison',text:`WTO projected ${grade.projected_score}; final ${grade.final_score}. ${grade.verdict.replaceAll('_',' ')}.`});
      bullets.push({key:'prediction_analysis',text:grade.summary});
    }
    return bullets;
  }

  function scoringTrendAxis(rows,maxValue){
    const max=Math.max(10,Math.ceil(Number(maxValue||0)/10)*10),yTop=26,yBottom=176,xLeft=40,xRight=455;
    const ticks=Array.from({length:max/5+1},(_,i)=>{const value=i*5;return {value,major:value%10===0,y:yBottom-value/max*(yBottom-yTop)}});
    const step=rows.length>1?(xRight-(xLeft+5))/(rows.length-1):0,weekXs=rows.map((_,i)=>xLeft+5+i*step);
    return {max,yTop,yBottom,xLeft,xRight,ticks,weekXs};
  }


  // Descriptive pregame read; never writes forecasts or calculates new betting leans.
  function gameTimeSummary(game, priorGames, revision, archive, history, now=Date.now(), research=null){
    const kickoff=Date.parse(game?.kickoff),cutoff=Math.min(kickoff,Number(now));
    const before=value=>Number.isFinite(Date.parse(value))&&Date.parse(value)<cutoff;
    const teams=[game.away,game.home],num=x=>typeof x==='number'&&Number.isFinite(x);
    const validProjection=p=>p&&num(p.away_score)&&num(p.home_score)&&p.away_score>=0&&p.home_score>=0&&(teams.includes(p.winner)||p.winner==='NO EDGE');
    const r=before(revision?.generated_at)?revision:null;
    const original=archive?.season===2026&&Number(archive.week)===Number(game.week)&&Number(archive.through_week)<Number(game.week)
      ?(archive.games||[]).find(x=>x.game_id===game.id&&x.away===game.away&&x.home===game.home&&Date.parse(x.kickoff)===kickoff&&before(x.projection_generated_at)&&validProjection(x.projection)):null;
    const q=research?.season===2026&&Number(research.week)===Number(game.week)&&research.game_id===game.id&&research.away===game.away&&research.home===game.home&&Date.parse(research.kickoff)===kickoff&&before(research.captured_at)?research:null;
    const canonical=validProjection(r?.independent_projection);
    const p=canonical?r.independent_projection:original?.projection;
    const projection=p?{away:p.away_score,home:p.home_score,winner:p.winner,probability:num(p.win_probability)&&p.win_probability>=0&&p.win_probability<=1?p.win_probability:null,
      confidence:canonical?r.confidence:null,kind:canonical?'Saved pregame projection':'Archived original baseline',asOf:canonical?(r.original_projection_generated_at||r.generated_at):original.projection_generated_at}:null;
    const m=r?.market_comparison, markets=[];
    function addMarket(x,kind){if(x&&teams.includes(x.favorite)&&num(x.spread)&&num(x.total)&&x.total>0&&before(x.asOf))markets.push({...x,kind});}
    addMarket(m&&{favorite:m.favorite,spread:m.spread,total:m.total,asOf:m.market_as_of,provider:m.provider,awayML:m.away_moneyline,homeML:m.home_moneyline},'Saved comparison');
    addMarket(q?.market&&{...q.market,asOf:q.market.as_of},'Researched market snapshot');
    addMarket(original&&{favorite:original.market?.favorite,spread:original.market?.spread,total:original.market?.total,asOf:original.market_as_of,provider:original.market_provider,awayML:original.market?.away_moneyline,homeML:original.market?.home_moneyline},'Archived market');
    // Only use the timestamp paired with the same ledger market; closing lines have their own capture.
    if(game.status==='scheduled')addMarket({favorite:game.favorite,spread:game.spread,total:game.total,asOf:game.marketAsOf,provider:game.priceProvider,awayML:game.awayMoneyline,homeML:game.homeMoneyline},'Last verified ledger market');
    const market=markets.sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf))[0]||null;
    const comparison=canonical&&market&&m&&before(m.market_as_of)&&market.favorite===m.favorite&&market.spread===m.spread&&market.total===m.total&&Date.parse(m.market_as_of)===Date.parse(market.asOf)?m:null;
    const completed=(priorGames||[]).filter(x=>x.id!==game.id&&x.status==='final'&&Number(x.week)<Number(game.week)&&before(x.kickoff)&&num(x.awayScore)&&num(x.homeScore));
    function form(team){
      const rows=completed.filter(x=>x.away===team||x.home===team).sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff));
      const scores=x=>x.away===team?[x.awayScore,x.homeScore]:[x.homeScore,x.awayScore];
      function record(xs){if(!xs.length)return null;let w=0,l=0,t=0;for(const x of xs){const [a,b]=scores(x);if(a>b)w++;else if(a<b)l++;else t++;}return w+'–'+l+(t?'–'+t:'');}
      const last=rows.slice(0,5),mean=i=>last.length?(last.reduce((sum,x)=>sum+scores(x)[i],0)/last.length).toFixed(1):null;
      const read=q?.team_reads?.[team]||r?.team_reads?.[team], clean=x=>typeof x==='string'&&x.trim()&&!/unverified|unavailable|not (?:fully )?(?:verified|confirmed)/i.test(x)?x.trim():null;
      const injuries=(q?.injuries||r?.injuries||[]).filter(x=>x.team===team&&before(x.verified_at)&&/^https:\/\//i.test(x.source_url||'')&&x.player&&(x.reported_status||x.status));
      const list=value=>Array.isArray(value)?value.map(clean).filter(Boolean).slice(0,4):[];
      const calculated={record:record(rows),recent:record(last),count:last.length,points:mean(0),allowed:mean(1),results:last.map(x=>{const [a,b]=scores(x);return (a>b?'W':a<b?'L':'T')+' '+a+'–'+b+' '+(x.away===team?'@ '+x.home:'vs '+x.away);}),
        upside:clean(read?.player_upside),risk:clean(read?.watch_out),path:clean(read?.keys_to_compete),
        pros:list(read?.pros),cons:list(read?.cons),
        injuries:injuries.slice(0,2).map(x=>x.player+' '+(x.reported_status||x.status)),
        injuryDetails:injuries.map(x=>({text:x.player+' '+(x.reported_status||x.status),url:x.source_url}))};
      return {team,...calculated,...(q?.form?.[team]||{})};
    }
    const matches=(history?.last_10||[]).filter(x=>((x.away===game.away&&x.home===game.home)||(x.home===game.away&&x.away===game.home))&&before(x.date)&&num(x.away_score)&&num(x.home_score)).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
    const last=matches[0],wins=t=>matches.filter(x=>x.winner===t).length;
    const homeMeetings=matches.filter(x=>x.home===game.home);
    const archiveHistory=last?{last:last.away+' '+last.away_score+'–'+last.home_score+' '+last.home+' ('+last.date+')',
      trend:game.away+' '+wins(game.away)+' wins · '+game.home+' '+wins(game.home)+' wins ('+matches.length+' archived meetings)',
      venue:homeMeetings.length?game.home+' '+homeMeetings.filter(x=>x.winner===game.home).length+' wins in '+homeMeetings.length+' hosted meetings':null,
      edge:wins(game.away)===wins(game.home)?'Even':wins(game.away)>wins(game.home)?game.away:game.home}:null;
    return {projection,market,teams:teams.map(form),history:archiveHistory,research:q,
      ats:comparison?.ats_lean??null,total:comparison?.total_lean??null,
      sources:[...(q?.sources||[]),...(r?.sources||[])].filter(x=>before(x.checked_at)&&/^https:\/\//i.test(x.url||'')),
      evidenceAsOf:r?.generated_at??null,archiveUsed:!!original,started:!(Number(now)<kickoff)};
  }

  // The compact card exposes existing evidence, never substitutes a new forecast.
  function gameTimeQuickRead(game, x){
    const p=x?.projection,m=x?.market;
    const line=n=>n>0?'+'+n:String(n);
    const teams=[game.away,game.home];
    const finite=n=>typeof n==='number'&&Number.isFinite(n);
    const scoreValid=p&&finite(p.away)&&finite(p.home)&&p.away>=0&&p.home>=0;
    const winner=scoreValid?(p.away===p.home?'Tie':p.away>p.home?game.away:game.home):'Unverified';
    let ats='Unverified',total='Unverified',slight=false;
    // These are score-implied forecasts against the validated pregame market,
    // not official model-edge calls, picks, or actual graded results.
    if(scoreValid&&m&&teams.includes(m.favorite)&&finite(m.spread)){
      const fav=m.favorite,other=fav===game.away?game.home:game.away;
      const margin=fav===game.away?p.away-p.home:p.home-p.away;
      const gap=margin-Math.abs(m.spread);
      ats=gap===0?'Push ('+fav+' '+line(-Math.abs(m.spread))+')':(gap>0?fav+' '+line(-Math.abs(m.spread)):other+' '+line(Math.abs(m.spread)));
      if(gap!==0&&Math.abs(gap)<=2){ats+=' · slight';slight=true;}
    }
    if(scoreValid&&m&&finite(m.total)&&m.total>0){
      const gap=p.away+p.home-m.total;
      total=gap===0?'Push '+m.total:(gap>0?'Over ':'Under ')+m.total;
      if(gap!==0&&Math.abs(gap)<=2){total+=' · slight';slight=true;}
    }
    const form=(x?.teams||[]).filter(t=>t.recent&&t.count).map(t=>t.team+' '+t.recent+' (last '+t.count+')').join(' · ');
    const assessment=[x?.ats?'ATS '+x.ats:null,x?.total?'Total '+x.total:null].filter(Boolean).join(' · ');
    return {winner,ats,total,slight,form,history:x?.history?.edge||null,assessment};
  }

  root.WTOUI={gameTimeQuickRead,gameTimeSummary,latestMarket,marketOutcome,evaluatePredictionOutcome,selectOutcomeSummary,weatherView,compactRead,pickSummary,postgameBullets,scoringTrendAxis};
})(typeof globalThis!=='undefined'?globalThis:this);
