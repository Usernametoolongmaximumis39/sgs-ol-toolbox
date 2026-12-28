import { read } from '../safe-read.js';
import { payment } from './payment.js';
import { captureEffects } from './capture-effects.js';
import { adapt, adjustGuide, allyOnly, chooseCapture, chooseHero, decide, events, tacticalPlan, targetScore, extended, order, rank, ref, weights } from './model-data.js';

const generals = new Map(extended.map(hero => [hero.id, hero]));
const stageByFight = new Map([[4084,0],[2561,1],[4097,2],[2555,3],[4211,4],[2571,5]]);
const valid = x => Number.isSafeInteger(Number(x)) && Number(x)>0;
const known = id => ref.get(Number(id))?.active;
const nameOf = seat => seat?.General?.GeneralName || seat?.General?.Name || seat?.GeneralName || seat?.name;
const starts = ['穷奇','蜀军','白虎','海和尚','骨龙','罗刹'];
const hasCost = data => payment(data) || data?.loseData?.length || data?.replaceArea > 0;
export function unsafeReward(data) {
  return !!(hasCost(data) || data?.data?.some?.(hasCost) || data?.data?.some?.(x => x?.subData?.some?.(hasCost)));
}
function stageFor(manager) {
  const current = stageByFight.get(Number(manager?.CurrenFightId));
  if (current != null) return current;
  // Unknown chapter paths do not inherit the simulator's fixed list of enemies.
  return null;
}

// Skill slots come from the same summary that the Classic skill bar uses.
// A missing capacity cannot authorize acquiring a monster skill.
function buildState(m, selected = []) {
  const data = m.UserGameData, me = data?.myGeneral;
  const hero = generals.get(Number(me?.uGeneralId));
  const equipped = Array.isArray(data?.itemId) ? data.itemId : [];
  const info = read(() => m.GetAllSkillInfo());
  const learned = Array.isArray(info?.userSkills) ? info.userSkills : [];
  const owned = [...new Set([...equipped, ...learned, ...selected].map(Number).filter(known))];
  const skills = owned.filter(i => ref.get(i).kind === '技能');
  const ally = owned.find(i => i === 2219 || i === 2220);
  const innate = hero?.innate || [];
  const max = valid(me?.uMaxHp) ? Number(me.uMaxHp) : 4;
  const hp = valid(me?.uHpSave) ? Math.min(max, Number(me.uHpSave)) : max;
  const capacity = Number.isInteger(info?.exCtn) && Array.isArray(info?.userSkills)
    ? Math.min(info.exCtn, info.maxEx ?? info.exCtn) : null;
  // Unknown local skill ids still occupy a slot.
  const unknown = learned.filter(id => ref.get(Number(id))?.kind !== '技能').length;
  const slots = capacity == null ? skills.length : Math.max(skills.length, capacity - unknown);
  const sets = Array.isArray(data?.schoolList) ? data.schoolList.map(Number) : [];
  return { id:hero?.id, innate, tags:hero?.tags, hp, max, buffs:owned, skills, ally,
    coins:Math.max(0,Number(m.Money ?? data?.money ?? data?.uCoin) || 0), purchases:0,
    sets, slots, capacityKnown:capacity != null };
}

export function guideGeneral(pool, id, rank, names, prefs) {
  return chooseHero(pool.map(ui => {
    const key=id(ui), known=generals.get(Number(key))?.name;
    const name=names?.[key] || ui.Card?.CardName || ui.Card?.SpecifyName || ui.GeneralName || known;
    return {ui, id:key, rank:rank(ui) ?? 0, name, identityMismatch:!!known && known!==name};
  }), prefs).ui;
}

const captures = new Map(events.map(event => [event.event,event]));
export function selectCapture(w,m,s,free) {
  if (s.config.policy !== 'model' || Number(m?.SeasonVo?.seasonId) !== 3) return null;
  const event = captures.get(Number(w.msg?.eventId));
  const unknown = { stop:'收妖选项未核实，请手动处理' };
  if (!event) return w.vo?.Name === '收妖' || free.some(x => /习得技能|收为己用/.test(x.title?.text)) ? unknown : null;
  const ids = captureEffects[event.event];
  if (ids?.[0] !== event.effect || unsafeReward(w.msg)) return unknown;
  const p = buildState(m);
  // Reject a stale effect mapping. When the native payload identifies the
  // actual skill, use it to disambiguate same-name variants.
  const optionData = w.vo?.OptionData;
  const slot = Array.isArray(optionData) ? optionData.findIndex(row => Number(row?.effect) === event.effect) : -1;
  const skillId = slot < 0 ? 0 : Number(w.msg?.data?.find?.(row => Number(row?.id ?? 0) === slot)?.subData?.[0]?.id);
  const offer = skillId > 0 ? {...event,skillId} : event;
  const {options} = chooseCapture(p,offer,'auto',stageFor(m) ?? 3);
  const choices = [];
  for (const option of options) {
    if (option.blocked) continue;
    const index = ['skill','ally','coin'].indexOf(option.key);
    if (Array.isArray(optionData) && !optionData.some(row => Number(row?.effect) === ids[index])) continue;
    const matches = free.filter(x => Number(x.id) === ids[index]);
    if (matches.length !== 1) continue;
    const item = matches[0], title = String(item.title?.text || '').trim();
    if (title && title !== ['习得技能','收为己用','获得铜币'][index]) continue;
    choices.push({ item, score:option.score, reason:option.label + ' · ' + option.why });
  }
  return choices.sort((a,b)=>b.score-a.score)[0] || unknown;
}

// Index every row by its original UI position. Never submit an ID taken from
// the model. The caller dispatches one still-available native row only.
export function selectOffer(m, session, items, allowed, selected = [], context = 'reward') {
  const plain = { index: allowed[0], reason: '' };
  if (!allowed.length || session.config.policy !== 'model' || Number(m?.SeasonVo?.seasonId) !== 3) return plain;
  const options = allowed.filter(i => known(items[i]?.id));
  if (!options.length) {
    if (allowed.some(i => ref.has(Number(items[i]?.id)))) return { stop: '战法版本或套装不匹配，请手动选择' };
    return plain;
  }
  const p = buildState(m,selected);
  const {buffs:owned, skills, ally, innate} = p;
  const indices = options.filter(i => {
    const x=ref.get(Number(items[i].id));
    if (owned.includes(x.id) || (!ally && allyOnly.has(x.id)) || (ally && [2219,2220].includes(x.id))) return false;
    return x.kind !== '技能' || ((!p.capacityKnown || p.slots > skills.length) && !innate.includes(x.name) && !skills.some(k => ref.get(k).name===x.name));
  });
  if (!indices.length) return { stop:'仅剩重复或需要同伴的选项，请手动取舍' };
  const stage = stageFor(m);
  const draft = session.draft, same = draft && draft.run===session.runNo && draft.hero===p.id;
  if (same) p.rank=draft.rank;
  // Resume-in-progress sessions have no verified opening. The count of
  // initial reward groups is independent of the number of free skill slots.
  const opening=!!same && context==='opening' && draft.battle===session.battleNo;
  const initial=same ? draft.initial : 0;
  const rows = indices.map(i=>ref.get(Number(items[i].id)));
  const scores = order(p, rows, opening ? -1 : stage ?? 0, 'full');
  const next = opening || stage == null ? 0 : context === 'camp' ? stage : stage + 1;
  if (opening || stage != null) adapt(scores, p, next);
  adjustGuide(scores,p,next,opening,initial);
  const best = scores[0];
  if (!best || !Number.isFinite(best.score)) return { stop:'无法核对候选评分' };
  return { index:indices[best.i], reason:best.name + ' · ' + best.why };
}

const baseIds = new Set([1,3,4,5,7,8,9,10,15,84,85,101,102]);
const normalize = c => {
  const k=Number(c.FirstSkillId ?? c.FirstSkill?.ID);
  if ([11111,11112,11114].includes(k)) return 1;
  if (c.IsEquipCard) return /甲|盾|八卦|藤/.test(c.CardName||'') ? 101 : 102;
  return baseIds.has(k) ? k : 0;
};
const fire = c => Number(c.FirstSkillId ?? c.FirstSkill?.ID) === 11111 || /^火杀$/.test(c.CardName);
const effectiveHp = f => (Number(f.Hp)||0) + (Number(f.Armor ?? f.Shield)||0);
export function encounter(manager, enemies, s) {
  if (s.config.policy !== 'model') return null;
  const names = enemies.map(nameOf);
  if (names.includes('海和尚')) return 3;
  if (names.includes('关平') && names.includes('关羽')) return 1;
  if (Number(manager?.SeasonVo?.seasonId) !== 3) return null;
  return stageFor(manager) ?? stageByFight.get(Number(s.startedFight)) ?? null;
}

// Classic numbers the suits heart, diamond, spade, club from 1. The
// simulator uses spade, heart, club, diamond from 0. Never infer a heart
// bonus from the generic red flag or from a hidden suit.
function viewCard(c) {
  const flower = read(()=>c.FlowerOnSeat) ?? read(()=>c.CardFlower);
  const red = read(()=>c.IsRed), black = read(()=>c.IsBlack);
  const suit = [null,1,3,0,2][flower] ?? c.Suit ?? c.suit ?? (red === true ? 3 : black === true ? 2 : null);
  return { FirstSkillId:normalize(c) || Number(c.FirstSkillId ?? c.FirstSkill?.ID), CardId:c.CardId,
    CardName:c.CardName, fire:fire(c), suit, num:c.CardNumber, Selected:!!c.Selected };
}
const shield = seat => Math.max(0,Number(seat.CurrentShield ?? seat.Armor ?? seat.Shield) || 0);
function opponent(seat) {
  const count = read(()=>seat.HandCardCount);
  return { name:nameOf(seat), Hp:Number(seat.Hp), shield:shield(seat),
    hand:{length:count != null && count !== '' && Number.isInteger(+count) && +count >= 0 ? +count : 4},
    vest:seat.HasArmor === true, delay:Number(seat.JudgeCardCount)>0, seat };
}
export function duelContext(m,depth,me,enemies,cards,canRemove) {
  if (depth!==1 && depth!==3 || !valid(me?.MaxHp)) return null;
  const p = buildState(Number(m?.SeasonVo?.seasonId) === 3 ? m : {});
  const owned = new Set([...p.buffs,...p.sets,...p.innate]);
  const foes = enemies.map(opponent);
  const hand = new Map(cards.map(ui=>[ui,viewCard(ui.Card)]));
  return { d:depth, hand, live:()=>foes, me:{Hp:Number(me.Hp), MaxHp:Number(me.MaxHp), shield:shield(me), hand:[...hand.values()]},
    limit:me.ShaNoLimit ? Infinity : Number(me.ShaMaxCount ?? 1), slashes:Number(me.ShaCount)||0,
    has:(...ids)=>ids.some(id=>owned.has(id)),
    sum:values=>Object.entries(values).reduce((n,[id,amount])=>n+(owned.has(Number(id))?amount:0),0),
    legalTarget:(card,f)=>![4,5].includes(card.FirstSkillId) || canRemove(f.seat) };
}

// Run the offline response/discard policy on a copy of the allowed rows.
// Only return the original UI object or a request to keep Nullification.
// The controller checks the current prompt and remains the sole click owner.
export function duelChoice(b,phase,allowed,question='',selected=null) {
  if (!b) return null;
  const simulated = allowed.map(ui=>({Card:b.hand.get(ui),Activated:true}));
  const env = {cfg:{tactic:'v41'},windows:new Set()};
  const cancel = {enabled:true,name:'btnCancel'};
  let result = null;
  const board = {...b, e:env, optimize:true, phase, question, bar:{btns:[cancel]},
    handUI:{cardUis:simulated,SelectContext:{CardSelector:{FirstSelectedCard:selected}}},
    pick(card){ result=allowed.find(ui=>b.hand.get(ui)===card); },
    press(button){ if (button===cancel) result='hold'; }};
  const plan = tacticalPlan(env,board,{phase:'battle',act(){}},{});
  plan?.act();
  return result;
}

// The controller checks selection legality and ownership first. This adapter
// can only sort that reduced list. No simulated card, coin or target is added.
export function pickCard(candidates, me, enemies, depth, duel) {
  const choices = candidates.map((ui,i) => ({id:normalize(ui.Card),i})).filter(row=>row.id);
  if (!choices.length || !valid(me.MaxHp)) return undefined;
  if (duel) {
    const best = decide(duel,choices.map(x=>duel.hand.get(candidates[x.i])))[0];
    const title = starts[depth]+' · '+best.why;
    if (best.score < 0) return {pass:true,title};
    if (Number.isFinite(best.score)) return { ui:candidates[choices[best.i].i], title };
    return undefined;
  }
  const scores = rank(choices,{ hp:Number(me.Hp),max:Number(me.MaxHp),weak:enemies.some(f=>effectiveHp(f)<=1) },weights);
  const best = scores[0];
  if (!Number.isFinite(best.score)) return undefined;
  return { ui:candidates[best.i], title:'选牌' };
}
export function blockedByRain(card,depth) {
  return depth===3 && (fire(card) || Number(card.FirstSkillId ?? card.FirstSkill?.ID) === 6);
}
export function focusCost(seat,depth,duel,card) {
  if (depth !== 1) return Number(seat.Hp);
  if (duel && card) {
    const c = viewCard(card);
    if (c.FirstSkillId !== 1 || c.suit != null) return -targetScore(duel,opponent(seat),c);
  }
  const hp=effectiveHp(seat);
  return hp<=1 ? -20 : hp - (nameOf(seat)==='关平' ? 2 : 0);
}
