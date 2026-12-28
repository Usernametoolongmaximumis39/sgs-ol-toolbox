import {TITLES} from './layouts.js';
import {resultSummary} from './result-summary.js';
import {assetSummary} from './asset-summary.js';

function rangeLabel(at,short) {
  const value = new Date(at + 28800000).toISOString();
  if(short)return value.slice(5,10) + ' · 北京时间 ' + value.slice(11,16);
  return value.slice(5,10) + ' 00:00 至 ' + value.slice(11,16) + ' · 北京时间';
}
function priority(group, name, favorites) {
  const order = favorites.indexOf(group + ':' + name);
  if (order >= 0) return order;
  const base = group === 'name' ? ['闪','桃','杀'].indexOf(name) : -1;
  return base < 0 ? 40 : 32 + base;
}
export function reading(key, data, item) {
  const deck = key === 'deck';
  const notes = {
    unknown:deck ? '等开局牌表或本局记录。' : '暂时无法确认当前账号。',
    unavailable:'请先在管理中安装、启用或更新' + (deck ? '卡牌' : '账本') + '插件。',
    disabled:'已关闭牌堆统计，可在卡牌设置中开启“牌堆顶底”。',
    loading:'正在读取本机记录…',
    error:'读取失败，暂时无法确认。',
    incomplete:'记录有缺口，无法确认支出。',
    empty:'今天未记录元宝收支，无法确认实际支出。'
  };
  const empty = {key, title:TITLES[key], label:'', caption:data.to ? rangeLabel(data.to,key==='results') : '', cells:[], note:notes[data.status] || ''};
  if (key === 'results') return resultSummary(empty,data);
  if (key === 'assets') return assetSummary(empty,data,item);
  if (key === 'ledger' && ['empty','incomplete'].includes(data.status) && Number.isSafeInteger(data.balance) && data.balance >= 0) {
    return {...empty, balance:String(data.balance), note:'当前余额 '+data.balance+' 元宝。'+empty.note};
  }
  if (data.status !== 'ok') return empty;
  if (!deck) return {
    ...empty, label:'已记录 ' + data.count + ' 笔',
    cells:[{name:'支出', value:String(data.expense), primary:true}, {name:'收入', value:String(data.income)}],
    note:data.partial ? '仅统计已有记录，数据有缺口。' : '分开统计收支，仅限已记录的变动。'
  };
  const {group, favorites} = item, prefix = data.complete ? '' : '≤';
  const rank = row => priority(group, row.label, favorites);
  const cells = [...data.rows].sort((a,b) => rank(a)-rank(b)).map(row => ({
    name:row.label, value:prefix + row.unseen, total:row.total, sub:row.subgroup,
    primary:rank(row) < 40, marked:favorites.includes(group + ':' + row.label)
  }));
  const source = data.self ? data.source === 'both' ? '合并' : data.source + ' 号' : '本号';
  const peer = data.self ? ' · ' + data.self + ' 我 / ' + (data.self === 'A' ? 'B ' : 'A ') + data.peer : '';
  return {...empty, cells, label:source + '未见 ' + prefix + data.unseen + ' / ' + data.total,
    caption:(data.complete ? '开局牌表减去已见牌' : '记录不全，仅显示上限') + peer,
    note:'可能含他人手牌。子类已计入总数。'};
}
