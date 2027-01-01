import test from 'node:test';
import assert from 'node:assert/strict';
import { guardedJournal, makeDelivery } from '../src/plugins/match-study/session.js';
import { beginRemoval, clean, resultsRevision, studyScope, stopSharingBuild } from '../src/shared/stats/store.js';
import { developmentDay } from '../src/shared/stats/source.js';

const day = '2026-12-31';
const token = 'c'.repeat(64);
function sample(channel = 'standard') {
  let writes = 0, data = {
    permit: { toolbox:studyScope, shareBuild:true },
    days: [{ day,token,aiQueue:[{ref:'older',client:{channel,version:'0.7.147'}}] }],
  };
  const counts=[];
  const journal = guardedJournal({
    async update(slot, edit) {
      const state=structuredClone(data);
      if (edit(state)) { data=structuredClone(state); writes++; }
      return state;
    },
  },{queued:() => ref => counts.push(ref)});
  return {journal, counts, get writes(){return writes;}, get data(){return data;}};
}

test('an upgrade does not send, count or relabel an old offline recording', async () => {
  const s = sample();
  const read = () => s.journal.update('user');
  assert.deepEqual((await read()).days[0].aiQueue,[]);
  assert.equal(s.writes,0);
  await s.journal.update('user',v=>{v.days[0].aiQueue.push({ref:'current'});});
  assert.deepEqual((await read()).days[0].aiQueue,[{ref:'current',projection:1}]);
  assert.deepEqual(s.counts,['current']);
  assert.equal(s.data.days[0].aiQueue.find(g=>g.ref==='older').projection,undefined);
  await s.journal.update('user',stopSharingBuild);
  assert(s.data.days[0].aiQueue.every(g=>!g.client));
  await s.journal.update('user',v=>clean(v,Date.UTC(2027,0,4)));
  assert.equal(s.data.days[0].aiQueue,undefined);
  assert.equal(s.data.days[0].token,token);
});

test('even a quarantined development build keeps that day isolated and can still withdraw', async () => {
  const s = sample('dev');
  assert(developmentDay((await s.journal.update('user')).days[0]));
  await s.journal.update('user',stopSharingBuild);
  assert(developmentDay(s.data.days[0]));
  await s.journal.update('user',beginRemoval);
  assert.deepEqual(s.data.days,[{day,token}]);
  assert.equal(s.data.permit,null);
  assert(s.data.revoking);
});

test('diagnostics require the existing result route and a separate current opt-in', () => {
  const req={route:'submit',body:{notice:resultsRevision,day,usage:false,shanhe:true,battle:true}};
  const probe={diagnostics:when=>when===day?{notice:'recording-1'}:undefined};
  for (const route of ['feedback','withdraw']) {
    const q={...req,route};
    assert.equal(makeDelivery(probe,q),q);
  }
  for (const overrides of [{usage:true},{battle:false},{shanhe:false},{notice:'old'},{day:'2026-12-30'}]) {
    const q={...req,body:{...req.body,...overrides}};
    assert.equal(makeDelivery(probe,q),q);
  }
  assert.equal(makeDelivery({diagnostics:()=>undefined},req),req);
  assert.equal(makeDelivery({diagnostics(){ throw Error('local error'); }},req),req);
  const next=makeDelivery(probe,req);
  assert.equal(next.body.diagnostics.notice,'recording-1');
  assert(!req.body.diagnostics);
  assert.deepEqual(makeDelivery(probe,{...req,ai:true}).body,{...req.body,projection:1});
});
