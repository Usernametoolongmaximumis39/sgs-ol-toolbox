// Browser-only projections. Keep the view independent of the game runtime and
// never pass entire backup records, sessions or vault metadata to the page.
const modes = { 26: '排位赛', 35: '斗地主', 44: '单骑无双' };
const nativeModes = { 132: 26, 148: 35, 149: 35, 160: 44 };
const positive = value => Number.isSafeInteger(value) && value > 0;
const timestamp = value => positive(value) && value <= 8640000000000000;
const text = value => typeof value === 'string' ? value.trim() : '';
const digits = value => positive(value) ? String(value) : text(value);
const newest = row => row.at ?? row.endedAt ?? row.frameAt ?? row.time;
const byTime = (a, b) => newest(b) - newest(a);

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function identifier(value, field) {
  const id = digits(value);
  check(/^\d{1,20}$/.test(id) && /[1-9]/.test(id), field + '无效，无法确认记录归属');
  return id;
}

function eventRow(row, id, local) {
  const { at, kind, type, prayer } = row;
  check(timestamp(at) && (kind === 'goods' || kind === 'prayer' || local && kind === 'notice') &&
    Array.isArray(row.items) && row.items.length <= 4096 && (kind === 'goods' || !row.items.length), '账本流水格式无效');
  const items = row.items.map(item => {
    check(positive(item?.id) && Number.isSafeInteger(item.delta) && item.delta !== 0, '物品编号或变动数量无效');
    const balance = item.balance ?? item.after;
    return { id: item.id, name: text(item.name) || '物品 ' + item.id, delta: item.delta,
      ...(local && Number.isSafeInteger(balance) && balance >= 0 && { balance }) };
  });
  const result = { id, at, kind, source: text(row.source), type: Number.isSafeInteger(type) ? type : null, items };
  if (local && text(row.note)) result.note = text(row.note);
  // Linked rewards already have their own goods event. Never add them twice.
  if (kind === 'prayer') {
    check(positive(prayer?.times) && positive(prayer.secId), '祈愿活动编号或次数无效');
    result.prayer = { name: text(prayer.name) || '祈愿活动 ' + prayer.secId, times: prayer.times,
      secId: prayer.secId, itemId: positive(prayer.itemId) ? prayer.itemId : null };
  }
  return result;
}

function modeId(value) {
  const mode = Number(digits(value)), id = nativeModes[mode] ?? mode;
  check(Object.hasOwn(modes, id), '无法识别对局模式');
  return id;
}

function generals(ids) {
  check(Array.isArray(ids) && ids.length && ids.length <= 256 &&
    ids.every(id => positive(Number(digits(id)))), '武将编号列表无效');
  return [...new Set(ids.map(Number))];
}

function sideOf(mode, position, figure) {
  if (mode === 35) return figure === 1 ? ['landlord', '地主'] : figure === 3 ? ['farmer', '农民'] : ['unknown', '身份未知'];
  if (mode === 26) {
    if (position === 1 || position === 4) return ['first', '先手（1、4）'];
    if (position === 2 || position === 3) return ['second', '后手（2、3）'];
  } else if (position === 1 || position === 2) return position === 1 ? ['first', '先手'] : ['second', '后手'];
  return ['unknown', '先后手未知'];
}

function matchRow(match, frame, names, publicId) {
  const mode = modeId((match ?? frame).mode);
  // Vault frames are nested within their match and only carry time and IDs.
  if (frame) check((publicId != null || modeId(frame.mode) === mode) && timestamp(frame.time), '出框时间无效或与战绩模式不符');
  if (match) {
    check(timestamp(match.endedAt ?? match.time) && [0, 1, 255, null].includes(match.result), '对局时间或结果无效');
  }
  const frameIds = frame ? generals(frame.general) : null;
  const generalIds = match ? generals(match.general) : frame.selected?.length ? generals(frame.selected) : [];
  if (!match) check(generalIds.every(id => frameIds.includes(id)), '选中武将与出框记录不符');
  const name = id => text(names?.[id]) || '武将 #' + id;
  const position = match?.position ?? frame?.position;
  const [sideId, side] = sideOf(mode, position, match?.figure ?? frame?.figure);
  const number = publicId ?? match?.gameId ?? match?.observedGameId;
  const row = {
    mode: modes[mode], modeId: mode, side, sideId, position: positive(position) && position <= 4 ? position : null,
    endedAt: match?.endedAt ?? null, frameAt: frame?.time ?? null, result: match?.result ?? null,
    duration: Number.isFinite(match?.duration) && match.duration >= 0 ? match.duration : null,
    generalIds, generals: generalIds.map(name), frameIds, frame: frameIds?.map(name) ?? null,
  };
  if (!match) row.frameOnly = true;
  else if (!row.endedAt) row.time = match.time;
  if (number != null) {
    row.gameId = identifier(number, '对局编号');
    row.gameIdSource = publicId != null ? 'official' : match.syncUnverified ? 'unverified' : match.gameId ? 'official' : 'settlement';
  }
  return row;
}

function index(rows, owner, ledger = false) {
  const result = new Map();
  for (const row of rows) {
    check(text(row?.id) && !result.has(row.id), '记录缺少编号或编号重复');
    if (ledger || row.account != null) check(digits(row.account) === owner, '备份中混有其他账号或缺少归属');
    result.set(row.id, row);
  }
  return result;
}

export function backupRecords(json) {
  const battle = json?.format === 'sgs-toolbox-appearances-v1';
  check(json?.schema === 1 && Array.isArray(json.records) &&
    (battle ? Array.isArray(json.matches ?? []) : !json.format && json.account?.id != null),
    '本机记录的备份格式无效，无法读取');
  const owner = identifier(battle ? json.accountId : json.account.id, '账号编号');
  const records = index(json.records, owner, !battle);
  const rows = [];
  if (battle) {
    // Only the plugin's record ID establishes a link. Nearby timestamps and
    // similar names are not enough evidence to assign a result to a frame.
    for (const [id, match] of index(json.matches ?? [], owner)) {
      rows.push(matchRow(match, records.get(id), json.names));
      records.delete(id);
    }
    for (const frame of records.values()) rows.push(matchRow(null, frame, json.names));
  } else {
    for (const [id, row] of records) rows.push(eventRow(row, id, true));
  }
  const nickname = battle ? '' : text(json.account.nickname);
  return { owner, label: nickname ? nickname + ' · ' + owner : '账号 ' + owner,
    stream: battle ? 'matches' : 'events', rows: rows.sort(byTime) };
}

export function sharedRecords(decrypted, observe = events => events) {
  const raw = [], matches = [], events = [], review = [];
  for (const [kind, id, details] of decrypted) {
    if (kind !== 'event' && kind !== 'match') continue;
    check(text(id) && details && typeof details === 'object', '分享记录格式无效');
    if (kind === 'match') matches.push(matchRow(details, details.frame, null, id));
    else raw.push({ ...eventRow(details, id, false), session: text(details.session), review: details.review === true });
  }
  for (const { session, review: pending, ...row } of observe(raw)) (pending ? review : events).push(row);
  return { events: events.sort(byTime), review: review.sort(byTime), matches: matches.sort(byTime) };
}
