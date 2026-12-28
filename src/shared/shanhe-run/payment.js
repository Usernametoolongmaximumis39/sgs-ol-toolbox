// Look at the current prompt, not the player's wallet. A free-looking caption
// must never override a price on the underlying button or its bound payload.
const charge = /元[宝寶]|充值|购买|支付|付费|扣款|花费|消耗(?:[0-9０-９一二三四五六七八九十百千两]+)?[张个枚份件張個]?(?:点券|铜币|钻石|换将卡|換將卡|道具)/;
const mentions = text => typeof text === 'string' &&
  charge.test(text.replace(/<[^>]*>|&nbsp;|&#(?:160|x[aA]0);|[\s\u200b-\u200d\ufeff]/g, ''));
function paidText(field) {
  return mentions(field) || mentions(field?.text) || mentions(field?.innerHTML) || mentions(field?._innerHTML);
}
function priced(v) {
  if (!v || typeof v !== 'object') return false;
  if (v.needPay || v.NeedPay || v.isPaid || v.needBuy || v.NeedBuy || v.isFree === false) return true;
  for (const key of ['price', 'cost', 'costNum', 'payNum', 'yuanBaoCost', 'costYuanBao', 'costYuanbao']) {
    const amount = v[key];
    if (amount != null && amount !== 0 && amount !== false && amount !== '' &&
        !(typeof amount === 'string' && /^0+(?:\.0+)?$/.test(amount))) return true;
  }
  return [v.label, v.subLabel, v.desc, v.title, v.txtOptMsg, v.Message, v.message,
    v.DescText, v.effectValue, v.text, v.costText, v.priceText].some(paidText);
}

export function payment(control) {
  return priced(control) || priced(control?.Data) || priced(control?.data);
}
