// A toolbox started mid-game can learn a hand before seeing a deck list.
// Login, the lobby and poker snapshots do not establish a card session.
function midGame({type,payload}){
  if(!payload||payload.isSend)return false;
  if(type==='toolbox:snapshot')return !payload.pokerReplay&&!payload.pokerTable&&
    (payload.inGame===true||payload.handCardIds?.length>0);
  return ['PubGsCMoveCard','PubGsCUseCard','PubGsCUseSpell','MsgReconnectGameHand',
    'decodeClientGetCardInfoResp','decodeGameDealPileTopCardList','ClientHappyGetFriendHandcardRep'].includes(type);
}

// The journal can outlive a plugin or a user-settings mount. A late replay
// must make the same decision as live delivery, even after the original
// player has returned. Keep membership off the public event and payload.
export function trackDeckEvents(journal,scope,getAccount){
  const other=new WeakSet();
  let dealOwner,observed,pending,start,left;
  function owner(){
    try{return String(getAccount()?.id||'');}
    catch{return '';}
  }
  scope.add(journal.subscribe(event=>{
    observed=owner();
    const sender=pending??observed;
    pending=undefined;
    if(event.type==='MsgGamePlayCardNtf'){
      dealOwner=sender;start=event.seq;left=undefined;
    }else if(dealOwner!==undefined&&sender!==dealOwner)other.add(event);
    else if(sender===left&&event.type==='toolbox:snapshot'){
      // The outgoing table can deliver a last hand after its leave reply.
      // Wait for the lobby, a fresh card action, or a different player.
      other.add(event);
      if(event.payload?.inGame===false)left=undefined;
    }
    else if(dealOwner===undefined&&midGame(event)){
      // A logged-out game scene may still contain seats or hand cards.
      // Neither bind to that empty owner nor replay those cards on login.
      if(!sender)other.add(event);
      else {dealOwner=sender;start=event.seq;left=undefined;}
    }else if(event.type==='ClientLeavetableRep'&&!event.payload?.isSend){
      // The reducer clears both a full and a partial hand on a confirmed
      // leave. A later mid-game login may then start an unrelated hand.
      dealOwner=undefined;left=sender;
    }else if(event.type==='toolbox:snapshot'&&event.payload?.inGame===false)left=undefined;
  }));
  return {
    // Native packets are projected synchronously and delivered in a later
    // task. A login between the two must not relabel pending card moves.
    capture:type=>type==='ClientLoginRep'?undefined:owner(),
    push(item){
      pending=item.sender;
      try{return journal.push(item.type,item.payload,item.at);}
      finally{pending=undefined;}
    },
    accepts:event=>!other.has(event),
    started:event=>start===event.seq,
    dealOwner:()=>dealOwner,
    observed:()=>observed
  };
}
