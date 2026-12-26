import { needsPublicFallback, observeResults } from './public-settlement.js';
import { flagged } from './battle-observations.js';
import { ownGame, outcome } from './table-journal.js';
import { field } from './info-runtime.js';
import { schedule } from './panel-session.js';

// A result is consumed at most once, and only after a live settlement.
// Before 0.6.344 the journal omitted Players. Join its end marker with the
// same session's field-projected public settlement, in either delivery order.
export function watchOutcome(ctx, consume, lost = ()=>{}) {
  let evidence, pending, received=false, blocked=false, timer;
  const legacy=needsPublicFallback(ctx) && typeof ctx.native?.observe==='function';
  function reset(){
    timer?.(); timer=null;
    evidence=pending=null; received=blocked=false;
  }
  function skip(){
    if(blocked)return;
    blocked=true; timer?.();timer=null; pending=evidence=null;lost();
  }
  function commit(){
    if (!pending || blocked) return;
    const s=pending;
    const result = s.result || (evidence && outcome(s,evidence.Players));
    if(!result){skip();return;}
    pending=evidence=null; timer?.();timer=null;
    consume(s,result);
  }
  if(legacy) {
    const flag = (packet,key)=>flagged(field(packet,key))?{session:ctx.getState().sessionId}:null;
    observeResults(ctx,sides=>{ if(!blocked){ evidence=sides; if(pending)commit(); } },skip,{
      MsgGameTurnNtf:packet=>flag(packet,'IsResume'), SmsgGamePlayerDead:packet=>flag(packet,'IsReset'),
    });
  }
  ctx.subscribe((s,event)=>{
    if(flagged(event.payload?.isSend))return;
    if(event.type==='MsgGamePlayCardNtf'){reset();if(s.partial)skip();return;}
    if(event.type==='ClientLoginRep' || event.type==='toolbox:gap' || s.partial || s.viewer) {skip();return;}
    if(event.type!=='MsgGameOver' || received || blocked)return;
    received=true;
    if(!ownGame(s)) {skip();return;}
    pending=s;
    if(legacy && !s.result && !evidence && event.payload?.Players===undefined) timer=schedule(ctx,commit,180);
    else commit();
  });
  ctx.scope.add(reset);
}
