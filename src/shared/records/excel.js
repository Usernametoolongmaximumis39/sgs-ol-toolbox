import { createWorkbook } from './workbook.js';

const sourceNames = new Map([
  ['DbsCcUserGoodshintNtf', '物品到账通知'], ['DbsCcUpdategoodsAttribNtf', '背包数量变化'],
  ['DbsCcUserDelgoodsNtf', '背包物品移除'], ['DbsCUpdatauserYaunbaoNtf', '元宝变动'],
  ['decodeClientSecretExploreRep', '祈愿确认'], ['ClientLoginRep', '登录记录'],
]);
export const sourceName = row => row.type === 2010 ? '祈愿奖励到账' : sourceNames.get(row.source) || row.source || '物品流水';
export const resultName = row => row.frameOnly ? '仅出框' :
  row.result === 0 ? '胜' : row.result === 1 ? '负' : row.result === 255 ? '平' : '未知';
export const gameSource = row => !row.gameId ? '' : row.gameIdSource === 'settlement' ? '本机结算' :
  row.gameIdSource === 'unverified' ? '未核实' : '官方战绩';

const col = (label, width, format) => ({ label, width, format });
const date = label => col(label, 23, 'datetime');
const num = label => col(label, 14, 'integer');
const rate = row => row.wins + row.losses ? row.wins / (row.wins + row.losses) : null;
const idText = id => id == null ? null : String(id);

export function balanceWorkbook(rows, account) {
  return createWorkbook([{
    name: '重要物品余额',
    columns: [col('账号', 34), col('物品名称', 26), col('物品 ID', 16), num('数量'), date('上次有效观察'),
      date('到期时间'), col('核对提示', 36)],
    rows: rows.map(row => [account, row.name, idText(row.id), row.count, row.at, row.expiresAt,
      row.review ? '同时间数量不一致，待核对' : null]),
  }]);
}

function battleSheets({ rows, summary, statistics }) {
  const scores = [num('胜'), num('负'), num('平'), num('未知'), col('胜率', 14, 'percent')];
  const tally = row => [row.wins, row.losses, row.draws, row.unknown, rate(row)];
  return [{
    name: '战绩与出框',
    columns: [date('结束时间'), col('模式'), col('身份或先后手', 20), num('号位'), col('结果'), num('时长（秒）'),
      col('出场或选中武将', 26), col('出框武将', 66), col('对局编号', 25), col('编号来源'), date('出框时间'),
      col('出场或选中武将 ID', 22), col('出框武将 ID', 44), date('旧记录时间')],
    rows: rows.map(row => [row.endedAt, row.mode, row.side, row.position, resultName(row), row.duration,
      row.generals.join('、'), row.frame?.join('、'), idText(row.gameId), gameSource(row), row.frameAt,
      row.generalIds.join('、'), row.frameIds?.join('、'), row.time]),
  }, {
    name: '武将统计',
    columns: [col('模式'), col('武将', 22), col('武将 ID'), num('出场'), ...scores],
    rows: statistics.map(row => [row.mode, row.name, idText(row.id), row.played, ...tally(row)]),
  }, {
    name: '战绩汇总',
    columns: [num('战绩局数'), num('出框局数'), num('仅出框'), ...scores],
    rows: [[summary.matches, summary.frames, summary.frameOnly, ...tally(summary)]],
  }];
}

function ledgerSheets({ stream, rows, amounts }) {
  const review = stream === 'review';
  const detail = {
    name: review ? '待核对' : '道具流水',
    columns: [date('记录时间'), col('来源', 20), col('物品名称', 28), col('物品 ID', 16),
      num('变动'), num('变动后数量'), col('祈愿活动', 24), num('祈愿次数'), col('流水编号', 42), col('说明', 40)],
    rows: [],
  };
  for (const row of rows) {
    // Keep one line per item and retain non-item events without manufacturing a zero.
    for (const item of row.items.length ? row.items : [null]) {
      detail.rows.push([row.at, sourceName(row), item?.name, idText(item?.id), item?.delta, item?.balance,
        row.prayer?.name, row.prayer?.times, idText(row.id), row.note]);
    }
  }
  if (review) return [detail];
  return [detail, {
    name: '收支汇总',
    columns: [col('物品名称', 28), col('物品 ID', 16), num('收入'), num('消耗'), num('净变动')],
    rows: amounts.map(row => [row.name, idText(row.id), row.income, row.expense, row.income - row.expense]),
  }];
}

export function exportExcel(data, scope) {
  const sheets = data.stream === 'matches' ? battleSheets(data) : ledgerSheets(data);
  sheets.push({ name: '查询范围', columns: [col('项目', 22), col('内容', 64)],
    rows: [...scope, ['记录数', data.rows.length], ['导出时间', new Date().toLocaleString('zh-CN')],
      ['时区', Intl.DateTimeFormat().resolvedOptions().timeZone],
      ['统计说明', data.stream === 'matches' ? '胜率仅计算胜负局，仅出框的记录不计入出场。' :
        data.stream === 'review' ? '待核对流水未计入收支汇总。' : '每件物品单列一行，同笔流水共用编号。未记录的数量留空。']] });
  return createWorkbook(sheets);
}
