import { nativeFilePicker } from '../../shared/native-file-picker.js';

const options = [
  ['advanced', '高级皮肤整理', true],
  ['quickDownload', '快速下载原图', true, 'advanced'],
  ['backgroundShortcut', '一键牌局背景（需插件）', true, 'advanced'],
  ['localShow', '本地三国秀', true],
  ['unlockSkin', '本地解锁皮肤', false],
  ['unlockDynamic', '本地解锁动态', false],
  ['unlockFifthGradeEffects', '本地解锁五阶特效', false],
  ['otherPlayers', '切换他人皮肤', false],
  ['crossServer', '更换其他服务器皮肤', false],
  ['yjcmDynamicOptimization', '皮肤显示优化', true],
];

const styles = `
[data-sgs-skin-settings] [hidden]{display:none!important}
[data-sgs-skin-settings]{display:grid;gap:.42em;min-width:0;font:inherit;line-height:1.4}
[data-sgs-skin-settings] .skin-option{display:flex;align-items:center;justify-content:space-between;gap:.6em;min-height:27px;cursor:pointer}
[data-sgs-skin-settings] .skin-option.is-disabled{color:var(--sgs-muted);cursor:default}
[data-sgs-skin-settings] .skin-children{display:grid;border-inline-start:1px solid var(--sgs-border);padding-inline-start:.7em;margin-inline-start:.15em}
[data-sgs-skin-settings] .skin-local-options{border-top:1px solid var(--sgs-border);margin-top:.25em;padding-top:.55em}
[data-sgs-skin-settings] .skin-local-picker{display:grid;gap:.45em;padding-top:.35em}
[data-sgs-skin-settings] p{margin:0;color:var(--sgs-muted);overflow-wrap:anywhere}
[data-sgs-skin-settings] .skin-error{color:var(--sgs-danger)}
[data-sgs-skin-settings] .skin-field{display:grid;gap:.2em;min-width:0}
[data-sgs-skin-settings] select{width:100%;font-size:inherit}
[data-sgs-skin-settings] .skin-actions{display:flex;flex-wrap:wrap;gap:.45em}
[data-sgs-skin-settings] button{min-height:30px;white-space:nowrap;font-size:inherit}
[data-sgs-skin-settings] .skin-catalogues{display:flex;gap:.45em;min-width:0;margin-top:.3em}
[data-sgs-skin-settings] .skin-catalogues button{min-width:0;max-width:100%;padding-inline:clamp(2px,calc(25% - 3.2em),.55em)}
`;

export function renderSkinPanel(ctx, local, reconfigure, container, openYjcm, _openForms, openMobile) {
  const { root, el, listen, button: panelButton, dispose } = ctx.ui.panel(container);
  root.dataset.sgsSkinSettings = '';
  const style = el('style', '', styles);
  const children = el('div', 'skin-children');
  const localOptions = el('div', 'skin-local-options');
  const toggles = new Map();
  for (const [key, title, fallback, prerequisite] of options) {
    const label = el('label', 'skin-option');
    const input = ctx.ui.styleSwitch(el('input')); input.type = 'checkbox';
    input.checked = ctx.settings.get(key, fallback) === true;
    if (key === 'yjcmDynamicOptimization') {
      label.title = '自己的外服皮肤保留框底纹饰，上方留给立绘。人物出框时自动收起武将名条和聊天输入行，点势力标志可展开名条和原框。';
      input.setAttribute('aria-description', label.title);
    }
    if (key === 'otherPlayers') {
      label.title = '悬停他人已亮出的武将框，点击换肤按钮。仅本机可见。';
      input.setAttribute('aria-description', label.title);
    }
    if (key === 'unlockFifthGradeEffects') {
      label.title = '未达五阶的自用武将在牌局中显示五阶特效，仅你可见。';
      input.setAttribute('aria-description', label.title);
    }
    label.append(el('span', '', title), input);
    const group = key === 'advanced' ? root : prerequisite === 'advanced' ? children : localOptions;
    group.append(label);
    toggles.set(key, input);
    listen(input, 'change', () => {
      if (input.disabled) return;
      ctx.settings.set(key, input.checked);
      reconfigure();
      setMessage('');
      update();
    });
  }
  const missingBackground = el('p', '', '需要启用「自定义背景」。');
  children.append(missingBackground);
  const localHint = el('p');
  localOptions.prepend(localHint);
  const showHint = el('p', '', '在个性化的三国秀页点「本地使用」，关闭后恢复官服装扮。原画收藏存入工具箱，其余同步到游戏。');
  toggles.get('localShow').parentElement.after(showHint);
  const unlockHint = el('p', '', '在游戏的「选择皮肤」窗口试用未开通皮肤。');
  const catalogues = el('div', 'skin-catalogues');
  for (const [open, title, cls] of [
    [openYjcm, '一将成名皮肤', 'skin-yjcm'],
    [openMobile, '移动版皮肤', 'skin-mobile'],
  ]) {
    if (!open) continue;
    const button = panelButton(title, null, () => {
      update();
      closeCatalogue?.();
      closeCatalogue = open({ target: selected && cross(selected) ? selected : undefined, trigger: button, onApply: update });
    });
    button.className = cls;
    catalogues.append(button);
  }
  localOptions.append(unlockHint, catalogues);
  const picker = el('div', 'skin-local-picker');
  const waiting = el('p'), seat = el('select', 'sgs-select');
  function field(label, input) {
    const node = el('label', 'skin-field'); node.append(el('span', '', label), input); return node;
  }
  const seatField = field('选择武将', seat);
  const actions = el('div', 'skin-actions');
  const reset = el('button', '', '恢复原皮肤');
  const importButton = el('button', '', '导入自定义图片');
  const file = el('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp'; file.hidden = true;
  const message = el('p'); message.setAttribute('role', 'status');
  for (const button of [importButton, reset]) button.type = 'button';
  actions.append(importButton, reset);
  picker.append(waiting, seatField, actions, message, file);
  root.append(children, localOptions, style);
  let selected, seatSignature, importing = false, disposed = false, closeCatalogue, portraitTarget;
  const cross = target => toggles.get('crossServer').checked && (target.isSelf || toggles.get('otherPlayers').checked);
  function setMessage(text, error = false) {
    message.textContent = text; message.classList.toggle('skin-error', error); message.hidden = !text;
  }
  function setSelect(select, items) {
    const last = select.value;
    const nodes = items.map(([value, label]) => { const item = el('option', '', label); item.value = value; return item; });
    select.replaceChildren(...nodes);
    if (items.some(([value]) => value === last)) select.value = last;
  }
  function update() {
    const advanced = toggles.get('advanced').checked;
    for (const [key, , , prerequisite] of options) {
      if (!prerequisite) continue;
      const input = toggles.get(key);
      input.disabled = !toggles.get(prerequisite).checked;
      input.parentElement.classList.toggle('is-disabled', input.disabled);
    }
    missingBackground.hidden = !advanced || ctx.backgrounds?.isInstalled?.() === true;
    const hint = toggles.get('unlockDynamic').checked ? '换肤仅你可见。自用皮肤的动态效果会自动播放。' : '换肤仅你可见。';
    if (localHint.textContent !== hint) localHint.textContent = hint;
    showHint.hidden = !toggles.get('localShow').checked;
    unlockHint.hidden = !toggles.get('unlockSkin').checked;
    if (!toggles.get('crossServer').checked) { picker.remove(); portraitTarget = selected = undefined; return; }
    if (!picker.parentElement) root.insertBefore(picker, style);
    const targets = local.refresh().filter(target => cross(target) && (local.allowsPortrait?.(target) ?? true));
    const seats = targets.map(target => [target.key, target.label]);
    const visibleSeats = JSON.stringify(seats);
    if (visibleSeats !== seatSignature) { setSelect(seat, seats); seatSignature = visibleSeats; }
    const next = targets.find(target => target.key === seat.value);
    // Native seat objects can be reused for a different general or game.
    const changed = ['key', 'id', 'general', 'seat', 'scene', 'avatar', 'deputy', 'isSelf']
      .some(key => portraitTarget?.[key] !== next?.[key]);
    if (changed) portraitTarget = next && { ...next };
    selected = next;
    seatField.hidden = !selected;
    importButton.hidden = !selected || !cross(selected);
    importButton.disabled = importing;
    reset.hidden = !selected;
    reset.disabled = !selected || !local.canReset(selected) || importing;
    waiting.hidden = Boolean(selected);
    waiting.textContent = '进入牌局后可为已亮出的武将导入图片。';
    if (changed) setMessage('');
  }
  listen(seat, 'change', () => update());
  listen(reset, 'click', () => {
    try { if (selected) local.reset(selected); setMessage('已恢复原皮肤。'); }
    catch (error) { setMessage(error.message, true); }
    update();
  });
  const portrait = nativeFilePicker(ctx, file, '读取你选择的武将图片，仅在本机替换立绘。', () => {
    if (disposed || importing) return null;
    update();
    return selected && cross(selected) ? portraitTarget : null;
  });
  listen(importButton, 'click', portrait.open);
  listen(file, 'change', async () => {
    const image = portrait.take();
    if (!image) return;
    const target = selected; importing = true; update();
    const keep = target.isSelf && ctx.native.account().id;
    try {
      if (await local.importPortrait(target, image) && !disposed) {
        setMessage(keep ? '图片已保存在本机，下次使用该武将时自动换肤。' : '图片已用于本局，仅你可见。');
      }
    }
    catch (error) { if (!disposed) setMessage(error.message, true); }
    finally { importing = false; if (!disposed) update(); }
  });
  const timer = ctx.window.setInterval(update, 750);
  const stop = ctx.scope.add(() => ctx.window.clearInterval(timer));
  setMessage(''); update();
  return () => { disposed = true; closeCatalogue?.(); stop(); dispose(); };
}
