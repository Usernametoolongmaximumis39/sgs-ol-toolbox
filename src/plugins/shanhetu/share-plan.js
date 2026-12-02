// The toolbox ships the same codec as an ES module. Both use their own season catalogue.
export function createShanheShare() {
  const base = 'https://www.bilibili.com/toy/Shtjd/index.html';
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const maxToken = 1024;
  const damaged = () => new Error('方案链接损坏或不完整，请重新复制');
  const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  function checksum(bytes) {
    let crc = -1;
    for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
    return ~crc >>> 0;
  }
  function base64(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function checkedBytes(body) {
    if (!/^[\w-]+$/.test(body) || body.length % 4 === 1) return null;
    const bytes = Uint8Array.from(atob(body.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    if (bytes.length < 5 || base64(bytes) !== body) return null;
    const payload = bytes.subarray(0, -4);
    return checksum(payload) === new DataView(bytes.buffer).getUint32(payload.length) ? payload : null;
  }
  // One extra sextet gives the XOR difference for a substitution. The CRC
  // checks the candidate position and also protects the parity character.
  function recover(token) {
    if (token.length < 8 || token.length > maxToken) throw damaged();
    const body = token.slice(0, -1);
    const intact = checkedBytes(body);
    if (intact) return intact;
    let delta = alphabet.indexOf(token[token.length - 1]), invalid = -1;
    if (delta < 0) throw damaged();
    for (let i = 0; i < body.length; i++) {
      const n = alphabet.indexOf(body[i]);
      if (n >= 0) delta ^= n;
      else if (invalid < 0) invalid = i;
      else throw damaged();
    }
    if (!delta && invalid < 0) throw damaged();
    let match;
    for (let i = invalid < 0 ? 0 : invalid; i < (invalid < 0 ? body.length : invalid + 1); i++) {
      const corrected = alphabet[Math.max(0, alphabet.indexOf(body[i])) ^ delta];
      const candidate = checkedBytes(body.slice(0, i) + corrected + body.slice(i + 1));
      if (candidate) {
        if (match) throw damaged();
        match = candidate;
      }
    }
    if (!match) throw damaged();
    return match;
  }
  function write(data) {
    const bytes = [];
    function put(value) {
      if (!Number.isSafeInteger(value) || value < 0 || value > 0x7fffffff) throw damaged();
      while (value >= 128) { bytes.push((value & 127) | 128); value >>>= 7; }
      bytes.push(value);
    }
    put(data.v); put(data.season); put(data.round);
    if (!['toy', 'game'].includes(data.source)) throw new Error('缺少方案来源');
    put(data.source === 'toy' ? 1 : 0); put(data.cost);
    // Consecutive paid IDs share one (gap, length) pair, even for a full tree.
    const ids = [...data.nodes].sort((a, b) => a - b);
    put(ids.length);
    for (let i = 0; i < ids.length;) {
      const start = i++;
      while (i < ids.length && ids[i] === ids[i - 1] + 1) i++;
      put(ids[start] - (ids[start - 1] || 0) - 1); put(i - start);
    }
    put(data.boxes.length);
    for (const [id, item] of data.boxes) { put(id); put(item); }
    const sets = data.loadouts ?? [data.equipped];
    put(sets.length); put(data.active ?? 0);
    for (const set of sets) {
      put(set.reduce((mask, item, i) => item === null ? mask : mask | (1 << i), 0));
      for (const item of set) if (item !== null) put(item);
    }
    const crc = checksum(bytes);
    bytes.push(crc >>> 24, (crc >>> 16) & 255, (crc >>> 8) & 255, crc & 255);
    const body = base64(bytes);
    if (body.length + 1 > maxToken) throw damaged();
    let parity = 0;
    for (const c of body) parity ^= alphabet.indexOf(c);
    return base + '#p=' + body + alphabet[parity];
  }
  function read(link) {
    const text = String(link).trim(), at = text.indexOf('#');
    const hash = at < 0 ? '' : text.slice(at + 1);
    if (!hash || !hash.startsWith('p=')) throw new Error('链接缺少新版方案片段，请粘贴完整链接');
    const bytes = recover(hash.slice(2));
    let offset = 0;
    function take() {
      let value = 0;
      for (let shift = 0; offset < bytes.length && shift <= 28; shift += 7) {
        const byte = bytes[offset++];
        value += (byte & 127) * 2 ** shift;
        if (value > 0x7fffffff) break;
        if (byte < 128) return value;
      }
      throw damaged();
    }
    const v = take(), season = take(), round = take(), source = take(), cost = take();
    if (v !== 2) throw new Error('不支持的方案版本');
    if (source > 1) throw damaged();
    const nodes = [], count = take();
    if (count > 256) throw damaged();
    while (nodes.length < count) {
      const first = (nodes[nodes.length - 1] || 0) + 1 + take(), length = take();
      if (!length || length > count - nodes.length) throw damaged();
      for (let i = 0; i < length; i++) nodes.push(first + i);
    }
    const boxes = [], boxCount = take();
    if (boxCount > count) throw damaged();
    for (let i = 0; i < boxCount; i++) boxes.push([take(), take()]);
    const sets = [], groups = take(), active = take();
    if (groups < 1 || groups > 6) throw new Error('装备方案须为 1 至 6 套');
    if (active >= groups) throw damaged();
    for (let i = 0; i < groups; i++) {
      const mask = take();
      if (mask > 63) throw damaged();
      sets.push(Array.from({length: 6}, (_, slot) => mask & (1 << slot) ? take() : null));
    }
    if (offset !== bytes.length) throw damaged();
    const data = { v, season, round, source: source ? 'toy' : 'game', cost, nodes, boxes, equipped: sets[active] };
    if (groups > 1) { data.loadouts = sets; data.active = active; }
    return data;
  }
  function validate(data, { season, round, byId, tactics, slots }) {
    function check(ok, reason) { if (!ok) throw new Error(reason); }
    check(data?.v === 2, '不支持的方案版本');
    check(data.source === 'toy' || data.source === 'game', '缺少方案来源');
    check(data.season === season && data.round === round, '剧本或轮次不匹配，当前支持剧本 ' + season + ' 第 ' + round + ' 轮');
    check(Array.isArray(data.nodes), '缺少已点亮节点列表');
    const paid = new Set(data.nodes);
    check(paid.size === data.nodes.length, '已点亮节点编号重复');
    const acquired = new Set();
    let cost = 0;
    for (const id of paid) {
      check(Number.isSafeInteger(id) && id > 0, '节点编号须为正整数');
      const node = byId.get(id);
      check(node, '本期没有节点 ' + id);
      for (const parent of node.parents) check(paid.has(parent), '节点 ' + id + ' 缺少前置 ' + parent);
      for (const reveal of node.reveals) check(paid.has(reveal), '节点 ' + id + ' 缺少显现条件 ' + reveal);
      if (!node.box && tactics.has(node.itemId)) acquired.add(node.itemId);
      cost += node.cost;
    }
    check(Array.isArray(data.boxes), '缺少已知盲盒列表');
    const boxes = new Map();
    for (const pair of data.boxes) {
      check(Array.isArray(pair) && pair.length === 2, '盲盒奖励格式错误');
      const [id, item] = pair, node = byId.get(id), tactic = tactics.get(item);
      check(Number.isSafeInteger(id) && id > 0 && Number.isSafeInteger(item) && item > 0, '盲盒及奖励编号须为正整数');
      check(node?.box && paid.has(id), '节点 ' + id + ' 不是已点亮的盲盒');
      check(!boxes.has(id), '盲盒 ' + id + ' 重复');
      check(tactic && !tactic.legacy, '本期战法表缺少盲盒奖励 ' + item);
      check(tactic.box === node.box, '奖励 ' + item + ' 不属于节点 ' + id + ' 的盲盒奖池');
      check(!acquired.has(item), '重复获得战法 ' + item);
      boxes.set(id, item);
      acquired.add(item);
    }
    const sets = data.loadouts === undefined ? [data.equipped] : data.loadouts;
    const active = data.active === undefined ? 0 : data.active;
    check(Array.isArray(sets) && sets.length >= 1 && sets.length <= 6, '装备方案须为 1 至 6 套');
    check(Number.isInteger(active) && active >= 0 && active < sets.length, '当前装备方案编号无效');
    for (const [group, set] of sets.entries()) {
      check(Array.isArray(set) && set.length === 6, '第 ' + (group + 1) + ' 套需要六个装备槽');
      const used = new Set();
      for (const [i, item] of set.entries()) {
        if (item === null) continue;
        const prefix = '第 ' + (group + 1) + ' 套第 ' + (i + 1) + ' 槽';
        check(Number.isSafeInteger(item) && item > 0, prefix + '战法编号须为正整数或空槽');
        check(acquired.has(item), prefix + '缺少已知战法来源 ' + item);
        check(!used.has(item), prefix + '重复装备战法 ' + item);
        check(slots[i] && cost >= slots[i][0], prefix + '未达到图册门槛');
        check(tactics.get(item).grade <= slots[i][1], prefix + '战法品质超限');
        used.add(item);
      }
    }
    check(Array.isArray(data.equipped) && data.equipped.length === 6 &&
      data.equipped.every((id, i) => id === sets[active][i]), '当前六槽与选中的装备方案不一致');
    check(data.cost === cost, '图册总价不符，按节点核算应为 ' + cost + ' 册');
    return { paid, boxes, sets, active, cost };
  }
  function selectSets(data, indices) {
    if (!indices) return data;
    const sets = data.loadouts ?? [data.equipped];
    const chosen = sets.map((_, i) => i).filter(i => indices.has(i));
    if (!chosen.length) throw new Error('请至少选择一套装备');
    const { loadouts, active = 0, ...single } = data;
    const next = Math.max(0, chosen.indexOf(active));
    single.equipped = sets[chosen[next]];
    if (chosen.length > 1) {
      single.loadouts = chosen.map(i => sets[i]);
      single.active = next;
    }
    return single;
  }
  return { read, validate, write, selectSets };
}
