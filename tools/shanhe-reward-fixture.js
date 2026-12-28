// Reusable in the runner tests and, via Playwright, inside the sandboxed host.
// The first click listener expects a real pointer event. The second one holds
// the native window, group metadata, live candidates and zero-based position.
export function mixedRewardFixture(input) {
  const { scene, show, calls, groups = [[2079, 2070]], limits = [] } = input || window.rewardHost;
  const data = [{ type: 1, id: 1, num: 200 }, ...groups.map((ids, i) => ({
    type: 6, id: 100+i, subData: ids.map(id => ({ id, type: 2, num: 1 }))
  }))];
  scene.SceneName = 'RogueSmallMapScene';
  const chosen = new Map();
  const meta = groups.map((_, i) => ({ Pra2: limits[i] ?? 1, Type: 2 }));
  function enable(on) {
    Object.assign(w.sureBtn, { enabled: on, _enabled: on, mouseEnabled: on });
  }
  const w = show('RogueAwardSelectWindow', {
    msg: { data, eventId: 4351 }, onlyone: false, curSelectedGroupIndex: -1,
    panel: { visible: true }, selectPanel: { visible: false },
    sureBtn: { visible: true, alpha: 1, renderVisible: true, gray: false,
      background: { mouseEnabled: true, renderVisible: true } },
    selectedDataDic: { getNumberKey: i => chosen.get(i) },
    ShowSelectItemList(vo, items, index) {
      if (this !== w || vo !== meta[index-1] || items !== data[index].subData)
        throw Error('wrong group binding');
      calls.push('open' + index);
      this.selectMaxNum = vo.Pra2;
      this.curSelectedGroupIndex = index;
      this.curSelectItemDatas = items;
      this.SelectItemList = items.map(Data => ({ Data }));
      this.selectPanel.visible = true;
      this.panel.visible = false;
      enable(true);
    },
    clickSelectGroupItem(item) {
      if (!this.curSelectItemDatas.includes(item)) throw Error('stale candidate');
      const i = this.curSelectedGroupIndex;
      if (!chosen.has(i)) {
        const ids = new Set();
        chosen.set(i, { ids, get count() { return ids.size; }, has: id => ids.has(id) });
      }
      chosen.get(i).ids.add(item.id);
      calls.push(item.id);
    },
    confimSelectItems() {
      calls.push('group' + this.curSelectedGroupIndex);
      this.selectPanel.visible = false;
      this.panel.visible = true;
      enable(meta.every((vo, i) => chosen.get(i+1)?.count === vo.Pra2));
    },
    confimSendSelect() {
      calls.push('claim');
      show();
    }
  });
  enable(false);
  w.ShowItemList = data.map((Data, i) => {
    const item = { Data, msg: w.msg, mouseEnabled: true,
      event(type, ev) { calls.push(type); return ev.currentTarget; } };
    if (i) item._events = { click: [
      { caller: item, method: item.event },
      { caller: w, method: w.ShowSelectItemList, args: [meta[i-1], Data.subData, i] }
    ] };
    return item;
  });
  return input ? w : undefined;
}
