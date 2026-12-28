// The shared command vocabulary is intentionally small. Neither side accepts
// JavaScript, native method names, network addresses or arbitrary object paths.
export const VERSION = 'sgs.cli.v1';
export const MAX_REPLY = 1024 * 1024;
export const MAX_REQUEST = 4096;
export const MAX_PAGE = 100;
export const stages = {
  lobby: '大厅', matching: '匹配', room: '房内等待', selecting: '选将', playing: '对局',
  settlement: '结算', reconnecting: '重连中', unknown: '未识别',
};
export const rights = Object.freeze({
  view: { title: '当前局面', read: '账号、区服、房间、可见手牌、操作提示。允许本机程序连续记录和离线回放。' },
  input: { title: '对局操作', read: '仅能响应当前局面已列出的操作。需同时开放局面读取，不能购买或使用背包道具。', control: true },
  bag: { title: '库存明细', read: '本号道具名称、编号、数量、有效期和更新时间。' },
  history: { title: '对局档案', read: '本号工具箱保存的对局与出框记录，允许导出。' },
  flow: { title: '道具流水', read: '本号工具箱账本中的收支、时间、来源和余额，允许导出。' },
});
export const operations = Object.freeze({
  status: 'view', show: 'view', choices: 'view', watch: 'view', unwatch: 'view', act: 'input',
  inventory: 'bag', records: 'history', ledger: 'flow', datasets: null,
});
export const errors = {
  USAGE: '参数不正确，运行 sgs help 查看用法。',
  LAUNCH: '独立窗口启动失败，请检查浏览器或开发版构建。',
  NOT_RUNNING: '本机服务未启动，请运行 sgs pair。',
  SERVICE_STATE: '本机数据目录中的 run.json 无效，请核对 SGS_CLI_HOME 或先将原文件另存后再配对。',
  NO_WINDOW: '没有可用的已配对窗口，请运行 sgs pair 并在开发版授权页配对。',
  AMBIGUOUS: '当前有多个窗口，请用 sgs windows 查看编号，再加 --window 指定一个。',
  WRONG_WINDOW: '指定的窗口已断开或不存在。',
  ACCOUNT_CHANGED: '账号不匹配或已经切换，请重新核对窗口和账号。',
  DISABLED: '对应插件未启用。库存和流水需要账本，对局档案需要出框与胜率统计。',
  DENIED: '当前连接未获相应权限，请在工具箱的本机程序授权页检查。',
  REVOKED: '权限已撤销或连接已经结束。',
  OFFLINE: '游戏尚未连接，等待重连后重新查询。',
  STALE: '提示、对局或窗口已变更，请重新读取 game choices。',
  DUPLICATE: '该提示已处理，拒绝重复执行。',
  INVALID_CHOICE: '参数不在当前合法选项中，未操作。',
  BUSY: '上一次请求尚未结束，请稍后再试。',
  REJECTED: '原生控件拒绝了操作。',
  UNKNOWN_RESULT: '无法确认操作结果，请查看游戏，不要重复提交。',
  RATE_LIMIT: '请求过于频繁，请稍后再试。',
  TIMEOUT: '等待窗口响应超时。',
  LIMIT: '结果超出安全上限，请缩小查询范围。',
  DISCONNECTED: '连接已断开，请重新配对。',
  ALREADY_WATCHING: '该窗口已有记录任务，请先用 game stop 结束。',
  NOT_WATCHING: '该窗口没有正在进行的记录。',
  NO_RECORD: '未找到本地回放。旧战绩只有摘要时不能复原逐步操作。',
  INVALID_RECORD: '回放或备份内容无效，请核对数据类型和文件版本。',
  CHANGED: '分页期间来源已变更，导出已取消，请重新查询。',
  IO: '本机读写失败，请检查路径、权限或剩余空间。',
  EXISTS: '输出文件已存在，请换一个文件名。',
  BAD_RESPONSE: '本机服务或窗口返回了无法识别的结果。',
  UNAVAILABLE: '数据源暂不可用。',
};
export function fail(code, message = errors[code]) {
  throw Object.assign(new Error(message || errors.UNAVAILABLE), { code });
}
export function failure(e) {
  const code = Object.hasOwn(errors, e?.code) ? e.code : 'UNAVAILABLE';
  return { code, message: (code === 'USAGE' || code === 'LAUNCH') && e.message ? e.message : errors[code] };
}
export const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
export const token = s => typeof s === 'string' && /^[a-zA-Z0-9_:-]{1,96}$/.test(s);
const count = n => Number.isSafeInteger(n) && n >= 0;
const short = s => typeof s === 'string' && s.length > 0 && s.length <= 96 && !/[\x00-\x1f\x7f]/.test(s);
export const checks = {
  account: x => typeof x === 'string' && /^[1-9]\d{0,19}$/.test(x),
  page: n => count(n) && n > 0 && n <= 1000000,
  size: n => count(n) && n > 0 && n <= MAX_PAGE,
  from: count, to: count, item: short, mode: short, id: short,
  dataset: s => ['matches', 'appearances'].includes(s),
  prompt: token, action: token, args: a => Array.isArray(a) && a.length <= 2 && a.every(short),
  watchId: token,
};
const paging = ['page', 'size'];
const fields = {
  inventory: [...paging, 'item'], records: [...paging, 'from', 'to', 'mode', 'id', 'dataset'],
  ledger: [...paging, 'from', 'to', 'item'], act: ['prompt', 'action', 'args'],
  watch: ['watchId'], unwatch: ['watchId'],
};
export function validate(op, params) {
  if (typeof op !== 'string' || !Object.hasOwn(operations, op) || !plain(params)) fail('USAGE');
  const keys = fields[op] || [];
  for (const [key, value] of Object.entries(params)) {
    if ((key !== 'account' && !keys.includes(key)) || !checks[key](value)) fail('USAGE');
  }
  if (params.from > params.to || (['act', 'watch', 'unwatch'].includes(op) && keys.some(k => !Object.hasOwn(params, k)))) fail('USAGE');
  return params;
}
