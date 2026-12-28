import { YUANBAO } from './model.js';

export function gap(balance, target, progress, step, price) {
  if (![balance, target, progress, step, price].every(Number.isSafeInteger) ||
      balance < 0 || progress < 0 || target <= 0 || step <= 0 || price <= 0) return null;
  const draws = Math.ceil(Math.max(0, target - progress) / step);
  return Number.isSafeInteger(draws * price) ? { draws, missing: Math.max(0, draws * price - balance) } : null;
}

export function budget(ui, wish) {
  const { el, input, listen } = ui;
  const box = el('details', 'sgs-fold'), status = el('p'), result = el('p');
  box.append(el('summary', '', '活动保底预算'), status,
    el('p','muted','手填目标、已有进度、每抽保底、单价和截止日。按抽数算时每抽填 1。只按当前余额估算，含绑定和限时元宝，请核对适用范围。'));
  let owner, view;
  const fields = ['保底目标','已有进度','每抽保底','每抽元宝','截止日'].map((name,i) => {
    const label = el('label', '', name);
    const field = input(name, i === 4 ? 'date' : 'number');
    if (i !== 4) field.min = i === 1 ? '0' : '1';
    label.append(field);
    box.append(label);
    listen(field, 'input', () => draw(view));
    return field;
  });
  const use = ui.button('按当前心愿进度带入', 'check', () => {
    const current = wish?.current(owner);
    if (!current) return;
    fields[0].value = '10000';
    fields[1].value = String(current.ratio);
    fields[2].value = '';
    draw(view);
  });
  box.append(use, el('p', 'muted', '心愿按万分比带入，1% 为 100 点。请手填每抽至少增加的点数，无保底时无法推算。'), result);
  function draw(v) {
    view = v;
    if (owner !== v.who.id) {
      owner = v.who.id;
      fields.forEach(field => { field.value = ''; });
    }
    const current = wish?.current(owner);
    use.disabled = !current;
    status.textContent = current ? '当前心愿 '+(current.ratio / 100)+'%' : '打开游戏心愿窗口可带入当前进度。';
    const balance = v.items.find(x => Number(x.ID) === YUANBAO)?.count;
    const date = fields[4].value;
    const calc = gap(balance, ...fields.slice(0,4).map(f => f.value === '' ? NaN : Number(f.value)));
    result.textContent = !owner || !Number.isSafeInteger(balance) ? '等待本账号元宝余额' :
      !calc || !date ? '填齐参数后显示缺口' : Date.parse(date+'T23:59:59.999+08:00') < Date.now() ? '活动已截止' :
      '截至 '+date+'（北京时间），保底还需 '+calc.draws+' 抽，按现有 '+balance+' 元宝计算，还差 '+calc.missing+' 元宝。';
  }
  listen(box, 'toggle', () => { if (view) draw(view); });
  return { box, draw };
}
