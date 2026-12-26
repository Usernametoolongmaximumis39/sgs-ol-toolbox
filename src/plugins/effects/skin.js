// Only bind battle seats. The skin preview window reuses the same classes.
const OPTIONS = ['selfSkin', 'otherSkin', 'skill'];
const ACTIONS = [1, 2, 3, 5]; // Type 4 must finish the native form transition.
const SKILLS = [2, 4, 5];
const HIT_PATH = /\/(?:animate|spine)\/(?:skillEffect\/(\d+)\/\d+\/jineng0(?:[2-9]|[1-9]\d+)|skinEffect(?:Small|New)\/(\d+)(?:_\d+)?\/jineng02)\.(?:sk|json|skel)(?:[?#]|$)/i;

export function createSkinEffects(ctx, api) {
  const { enabled, mask, unmask, patch, read, alive, items, ready, hit } = api;
  const hits = new Map(), previews = new WeakSet(), owned = new WeakSet();
  const layers = new WeakSet();
  let casting = null;
  const model = ui => read(() => ui.seat) || read(() => ui.Seat);
  const side = ui => read(() => model(ui).IsSelf);
  function category(own, skill) {
    if (own === true && enabled('selfSkin')) return 'selfSkin';
    if (own === false && enabled('otherSkin')) return 'otherSkin';
    if (enabled('selfSkin') && enabled('otherSkin')) return 'selfSkin';
    return skill && enabled('skill') ? 'skill' : '';
  }
  function apply(node, key) {
    if (!alive(node)) return;
    if (key) { owned.add(node); mask(node, key); }
    else if (owned.delete(node)) unmask(node);
  }
  function inspect(node) {
    if (!alive(node)) return false;
    // Only recover already-playing hits from a battle seat or the scene
    // itself. The skin viewer can load the very same files.
    if (!hits.has(node) && OPTIONS.some(enabled)) {
      const url = read(() => Object.getOwnPropertyDescriptor(node, 'effectUrl')?.value);
      if (typeof url === 'string' && HIT_PATH.test(url)) {
        const parent = read(() => node.parent);
        if (parent && (layers.has(parent) || parent === read(() => ctx.game.getScene()))) remember(url, node);
      }
    }
    if (hits.has(node)) {
      const source = hits.get(node);
      const url = read(() => node.EffectUrl || node.effectUrl);
      if (!url || url === source.url) {
        apply(node, category(source.own, true));
        return true;
      }
      hits.delete(node); apply(node, '');
    }
    // Normal and dual-general fallback animations load directly, bypassing InitEffect.
    if (enabled('skill') && read(() => node.poolName) === 'GeneralSkillEffect') {
      mask(node, 'skill'); return true;
    }
    return false;
  }
  function sceneEffect(ui, [node]) {
    if (!alive(node) || inspect(node)) return;
    // A texture loader can retain an earlier copy of the completion method.
    if (read(() => ui.skinRoundEffect === node || ui.spSkinRoundEffect === node)) apply(node, category(side(ui), false));
    if (read(() => ui.skinSkillEffect === node || ui.animDdzGongJi === node)) apply(node, category(side(ui), true));
    if (!enabled('kill')) return;
    for (const record of items(read(() => ui.killEffectDict), 32)) {
      if (read(() => record.killEffect1 === node || record.killEffect2 === node)) {
        mask(node, 'kill'); break;
      }
    }
  }
  function sync(ui, fallbackType) {
    const own = side(ui), skill = category(own, true), round = category(own, false);
    const type = read(() => ui.playingNewSpType) ?? fallbackType;
    const action = category(own, SKILLS.includes(type));
    for (const key of ['playingNewSpEffect', 'newFullScreenEffect']) {
      const node = read(() => ui[key]);
      if (!previews.has(node)) apply(node, action);
    }
    for (const key of ['outAvatarEffect', 'outAvatarEffect2', 'skinSkillEffect', 'animDdzGongJi']) apply(read(() => ui[key]), skill);
    // Leave the active-turn marker (skinRoundEffectList) and idle avatar intact.
    for (const key of ['skinRoundEffect', 'spSkinRoundEffect']) apply(read(() => ui[key]), round);
  }
  function action(ui, args, invoke) {
    if (args[3] || args[4] || read(() => ui.SpObj)) {
      const result = invoke();
      for (const node of [read(() => ui.playingNewSpEffect), read(() => ui.newFullScreenEffect)]) {
        if (alive(node)) previews.add(node);
      }
      return result;
    }
    const key = category(side(ui), SKILLS.includes(args[0]));
    // 业火淬魂 schedules additional independent actions from this optional presentation.
    if (key && ACTIONS.includes(args[0]) && Number(read(() => model(ui).SkinItemID)) === 75001) {
      hit(key); return;
    }
    const result = invoke(); sync(ui, args[0]); return result;
  }
  function hideIdle(ui, _args, invoke) {
    // This notification only hides the idle portrait for the action. Never
    // intercept transition labels, skill events or STOPPED cleanup.
    const type = read(() => ui.playingNewSpType), node = read(() => ui.playingNewSpEffect);
    if (!alive(node) || previews.has(node) || read(() => ui.SpObj || ui.spParams)
        || !ACTIONS.includes(type) || !category(side(ui), SKILLS.includes(type))) return invoke();
  }
  function followUp(ui, args, invoke) {
    // STOPPED / Skill fires later. The first route synchronously dispatches
    // SKILL_HURT to one or more targets, the second creates a scene overlay.
    const previous = casting;
    casting = { own: side(ui), url: args[2] };
    try { return invoke(); }
    finally { casting = previous; }
  }
  function remember(url, node) {
    if (!alive(node) || typeof url !== 'string' || !url) return;
    let source = casting;
    if (!source || source.url !== url) {
      // An old STOPPED listener may predate the hooks. Only infer a side
      // from an unambiguous skin match, never from the seat receiving damage.
      const match = HIT_PATH.exec(url);
      if (!match) return;
      const id = Number(match[1] || match[2]);
      const seats = read(() => ctx.game.getSeatUIs().slice(0, 16)) || [];
      const owners = seats.filter(ui => read(() => Number(model(ui).SkinID) === id || Number(model(ui).SkinItemID) === id));
      source = { url, own: owners.length === 1 ? side(owners[0]) : undefined };
    }
    if (hits.size < 256) hits.set(node, source);
  }
  function refresh() {
    for (const node of hits.keys()) if (!alive(node)) hits.delete(node);
  }
  function seat(ui) {
    if (!alive(ui)) return;
    if (OPTIONS.some(enabled) || enabled('kill')) patch(ui, 'addGameSceneEffect', sceneEffect);
    if (!OPTIONS.some(enabled)) return;
    const layer = read(() => ui.effectSprite);
    if (alive(layer)) layers.add(layer);
    for (const method of ['playGeneralSpEffect', 'loadSkinHasSkillComplete', 'playNewFullScreenEffectOnce',
      'playSkinRoundEffect', 'showSkinEffect', 'skinInWindowLoaded', 'ddzGongJiImgLoaded']) {
      if (patch(ui, method, self => sync(self))) OPTIONS.forEach(ready);
    }
    if (patch(ui, 'onPlayNewSpEffect', null, '', action)) OPTIONS.forEach(ready);
    patch(ui, 'onLoadSpineComplete', null, '', hideIdle);
    for (const method of ['generalSpEffectStop1', 'generalSpEffectStop2']) {
      if (patch(ui, method, null, '', followUp)) OPTIONS.forEach(ready);
    }
    patch(ui, 'getEffectByUrl', (_self, [url], node) => { remember(url, node); inspect(node); });
    sync(ui);
  }
  function clear(reconfigure = false) {
    casting = null;
    if (!reconfigure) return hits.clear();
    // Re-evaluate in-flight effects attached outside the discovery tree.
    for (const node of hits.keys()) {
      if (alive(node)) inspect(node);
      else hits.delete(node);
    }
  }
  return { seat, inspect, category, refresh, clear };
}
