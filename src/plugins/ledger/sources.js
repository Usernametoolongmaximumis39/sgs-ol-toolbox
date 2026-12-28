const sourceNames = { DbsCcUserGoodshintNtf: '物品到账通知', DbsCcUpdategoodsAttribNtf: '背包数量变化', DbsCcUserDelgoodsNtf: '背包物品移除', DbsCUpdatauserYaunbaoNtf: '元宝收支通知', 120004: '祈愿台成功确认', decodeClientSecretExploreRep: '祈愿台成功确认', ClientLoginRep: '登录确认' };
const reasonNames = { 1: '赠送', 2: '购买', 3: '系统赠送', 5: '礼包', 8: '任务奖励', 9: '排位奖励', 15: '签到奖励', 26: '合成', 27: '分解', 58: '祈福', 2010: '祈愿台奖励' };
export function sourceName(source) {
  return Object.hasOwn(sourceNames, source) ? sourceNames[source] : '其他记录';
}
export function reasonName(source, type) {
  if (type == null) return '';
  return source === 'DbsCcUserGoodshintNtf' ? reasonNames[type] || '原因类型 ' + type : '原因代码 ' + type;
}
