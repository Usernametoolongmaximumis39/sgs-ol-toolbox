// These four distributions used a single card-panel subscription that reads
// only the state argument. Give it an idle view while the deal belongs to a
// different login. No extra event is put into the journal or the reducer.
const legacy=new Map([
  ['0.1.130','5bc2a680dc08a290fa5334b3856dbaff5274f2d31a19834733fabbe0ed043d6d'],
  ['0.1.131','daefaa97fc9e2107a0d99195c3fdb6a29619bbbc32fc7a4abc6d923ba2985a5d'],
  ['0.1.132','46b16c03898b311239621d1a8b5d8ec679a59ba01b62ef6a98041e1a79fe082a'],
  ['0.1.133','d8e8d477ca1aab93903de11ac7a4b073d9d6e706b3956b9f31f3ffccb342b53b']
]);

export function protectLegacyDeck(slot,scope,sources,digest){
  const {id,version}=slot.module.manifest;
  if(id!=='cards'||!digest||legacy.get(version)!==digest||!sources?.watchDeckCurrent)return;
  const idle=slot.module.initialState();
  const stop=sources.watchDeckCurrent(current=>{
    if(scope.closed||slot.scope!==scope)return;
    const view=current?undefined:idle;
    if(slot.retiredDeck===view)return;
    slot.retiredDeck=view;
    for(const [fn,off] of [...slot.listeners]){
      if(slot.listeners.get(fn)===off)scope.run(fn,view??slot.state);
    }
  });
  scope.add(()=>{
    stop();
    slot.retiredDeck=undefined;
  });
}
