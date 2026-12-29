import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { read } from '../../shared/safe-read.js';
import { isLightSurface } from './officer-style.js';

const KEYBOARD_STYLE = 'position:fixed;left:0;top:0;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);pointer-events:none;white-space:nowrap';
const TITLE = '请至少选择一个举报理由';
const SEND = '提交举报', CANCEL = '取消';
const BLOCK = '加入游戏黑名单', BLOCK_TIP = '加入游戏黑名单，好友会移出好友列表';
const blockLabels = { blocked: '已在游戏黑名单中', pending: '等待游戏确认', unavailable: '暂时无法拉黑' };

function prompt(ctx, message) {
  if (ctx.scope.signal.aborted) return;
  try {
    const dispatcher = ctx.game.getDispatcher();
    if (dispatcher?.ShowTextPrompt) return dispatcher.ShowTextPrompt(message);
  } catch { /* scene already gone */ }
  ctx.notify?.(message);
}

// The client uses HTML in the confirmation body. Keep player-controlled names
// on a single line and out of its markup and links.
function displayName(name) {
  const chars = [...name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').replace(/[<>&]/g, c => ({ '<': '＜', '>': '＞', '&': '＆' })[c])];
  return chars.length > 10 ? chars.slice(0, 9).join('') + '…' : chars.join('') || '昵称未知';
}

// Keep Classic's checkbox label, hit testing, change event and lifetime. Only
// replace its square texture with the toolbox switch skin. The native label
// covers the whole row, including the non-interactive track.
function styleBlacklistSwitch(ctx, win) {
  const box = win.checkBox, L = ctx.window.Laya ?? ctx.window.laya;
  box.background.visible = false;
  box.background.width = 0;
  box.labelPadding = '0,0,0,0';
  Object.assign(box.textField, { width: 143, height: 29, align: 'right', valign: 'middle' });
  box.pos(22, 179);
  const rail = new L.Sprite();
  rail.mouseEnabled = false;
  rail.pos(box.x, box.y + 6);
  win.addChild(rail);
  function paint(p = ctx.ui.nativeTheme.palette) {
    const g = rail.graphics, on = box.selected;
    rail.visible = box.enabled;
    box.textField.align = box.enabled ? 'right' : 'center';
    if (!box.enabled) return;
    g.clear();
    const pill = (r, color) => {
      g.drawCircle(9, 9, r, color);
      g.drawCircle(25, 9, r, color);
      g.drawRect(9, 9 - r, 16, r * 2, color);
    };
    pill(9, on ? p.accent : p.muted);
    pill(8, on ? p.selected : p.bg);
    g.drawCircle(on ? 25 : 9, 9, 6, on ? p.highlight : p.muted);
  }
  ctx.ui.nativeTheme.watch(paint, { target: rail });
  return { paint, remove: () => rail.destroy(true) };
}

// Classic can clear the confirmation itself, including on the window's X.
function clearBlacklistChoice() {
  this.onClose?.(true);
  this.thisObject = this.callBack = this.onClose = null;
}

function openDialog(ctx, report, name, send, trigger) {
  const doc = ctx.document;
  const block = report.block;
  let layer, data, win, keys, off, offCapture, skin, blockStatus, closed = false;
  const active = () => !closed && win && layer.ConfirmWin === win && win.parent && win.confirmData === data;
  function close(nativeClosed = false) {
    if (closed) return;
    const owned = active(), focused = keys?.contains(doc.activeElement);
    closed = true;
    offCapture?.(); off?.(); keys?.remove(); skin?.remove();
    if (owned && !nativeClosed) layer.HideConfirmWin();
    if (focused && owned && !trigger.hidden && !ctx.scope.signal.aborted) trigger.focus();
  }
  try {
    const dispatcher = ctx.game.getDispatcher();
    layer = findNativeListenerOwner(dispatcher, ['SHOW_COMFIRM_TIPS_EVENT'], owner => typeof owner?.HideConfirmWin === 'function');
    if (!layer) throw new Error();
    if (layer.ConfirmWin?.parent) { prompt(ctx, '请先处理当前游戏提示'); return; }
    const reasons = [...new Set(report.reasons)], labels = [...reasons, CANCEL, SEND];
    const submitted = new Set(report.submitted), selected = new Set();
    const remaining = reasons.filter(reason => !submitted.has(reason));
    const title = `举报「${displayName(name)}」`;
    const instruction = !remaining.length ? '可用理由均已提交' : submitted.size ? '可追加多项理由' : '请选择理由（可多选）';
    const lines = report.shanhe ? ['确认举报本局扮演者？', '向工具箱举报服务发送双方用户码',
      '和扮演者战法。仅战法交智谱 AI 评分。', '不上传录像，仅在山河图提示。']
      : [instruction + '，提交至工具箱举报服务', '附双方用户码、官阶、场次、座位和身份。',
      (report.replay ? '同时' : '赛后') + '上传整局录像，资料不全则举报无效。'];
    const buttons = new Map(), controls = new Map();
    function paintChoices() {
      const box = skin && win.checkBox;
      if (box) {
        const key = controls.get(BLOCK);
        blockStatus = block.status;
        box.enabled = !blockStatus;
        if (!box.enabled) box.selected = false;
        box.label = blockLabels[blockStatus] || BLOCK;
        const tip = blockLabels[blockStatus] || BLOCK_TIP;
        box.ToolTip = tip;
        key.disabled = !box.enabled;
        key.checked = box.selected;
        key.setAttribute('aria-label', tip);
        skin.paint();
      }
      const summary = selected.size ? (submitted.size ? '本次追加 ' : '已选 ') + selected.size + ' 项，提交至工具箱举报服务' : lines[0];
      const first = box?.selected ? (report.shanhe ? '确认举报扮演者？' : '提交至工具箱举报服务，') + '拉黑会解除好友关系。' : summary;
      win.contentTxt.innerHTML = [first, ...lines.slice(1)].join('<br/>');
      for (const reason of reasons) {
        const button = buttons.get(reason), key = controls.get(reason);
        const locked = submitted.has(reason), chosen = selected.has(reason);
        button.selected = locked || chosen;
        button.enabled = !locked;
        // Classic dispatches by button.label. Only change its text field, so
        // clicking a selected reason still invokes the same native callback.
        button.textField.text = (locked ? '已报·' : chosen ? '已选·' : '') + reason;
        key.disabled = locked;
        key.setAttribute('aria-pressed', String(button.selected));
        if (locked) key.setAttribute('aria-label', reason + '，已提交');
      }
      buttons.get(SEND).enabled = report.shanhe || selected.size > 0;
      buttons.get(SEND).textField.text = box?.selected ? '举报并拉黑' : SEND;
      controls.get(SEND).textContent = buttons.get(SEND).textField.text;
      controls.get(SEND).disabled = !report.shanhe && !selected.size;
    }
    function choose(label) {
      if (!active()) return;
      if (label === CANCEL) return close();
      if (label === SEND) {
        if (!report.shanhe && !selected.size) return prompt(ctx, remaining.length ? TITLE : '可用理由均已提交');
        const alsoBlock = skin && win.checkBox.enabled && win.checkBox.selected;
        close();
        send(remaining.filter(reason => selected.has(reason)), alsoBlock ? block : null);
        return;
      }
      if (submitted.has(label)) return;
      if (!selected.delete(label)) selected.add(label);
      paintChoices();
    }
    data = dispatcher.CreateConfirmData().SetTitle(title).SetContent(lines.join('<br/>'), 'center')
      .SetCanClose(true).SetClickBtnClose(false);
    if (block) data.SetCheckBoxData?.({
      label: BLOCK, layType: 0, selected: false, thisObject: data,
      callBack() { if (active() && skin) paintChoices(); },
      onClose: close, Clear: clearBlacklistChoice,
    });
    for (const label of labels) data.AddButton(item => {
      item.SetLabel(label).SetStyle(label === SEND ? 1 : 2);
      if (label === CANCEL) item.SetAsCancel(data, () => close());
      else item.SetAsConfirm(data, () => choose(label));
    });
    data.ShowConfirmWindow();
    win = layer.ConfirmWin;
    if (!active() || !win.titleTxt || !win.contentTxt || !Array.isArray(win.btnList)) throw new Error();
    offCapture = ctx.ui?.onOriginalScreenshot?.(tx => {
      if (!active()) return;
      tx.hide(win);
      if (win.modalBg) tx.hide(win.modalBg);
    });
    for (const button of win.btnList) buttons.set(button.label, button);
    if (!labels.every(label => buttons.has(label))) throw new Error();
    // Fit the two long teammate reasons on the first row of Classic's 391px
    // window. Four short labels fit below them even with the 已选/已报 prefix.
    const group = (items, y) => items.forEach((label, index) => {
      const button = buttons.get(label);
      const compact = items.length === 4;
      if (reasons.includes(label)) {
        button.width = compact ? 84 : 110;
        if (button.textField.fontSize > 14) button.textField.fontSize = 14;
      }
      button.x = Math.round((win.width - button.width) / 2 + (index - (items.length - 1) / 2) * (compact ? 88 : 119));
      button.y = y;
    });
    if (!report.shanhe) {
      win.contentTxt.y = 42;
      const split = reasons.length <= 3 ? reasons.length : Math.min(3, Math.ceil(reasons.length / 2));
      group(reasons.slice(0, split), reasons.length > 3 ? 102 : 121);
      group(reasons.slice(split), 137);
    }
    if (block && win.checkBox) {
      skin = styleBlacklistSwitch(ctx, win);
      const cancel = buttons.get(CANCEL), submit = buttons.get(SEND);
      submit.x = win.width - 22 - submit.width;
      cancel.x = submit.x - 12 - cancel.width;
      cancel.y = submit.y = 179;
    } else if (!report.shanhe) {
      group([CANCEL, SEND], 179);
    }

    // Laya buttons live on canvas. Mirror their names, focus and enabled state
    // for assistive technology without putting a second window over the game.
    keys = doc.createElement('div'); keys.style.cssText = KEYBOARD_STYLE;
    keys.setAttribute('role', 'dialog'); keys.setAttribute('aria-modal', 'true');
    keys.setAttribute('aria-label', [title, ...lines].join('。'));
    for (const label of [...reasons, ...(skin ? [BLOCK] : []), CANCEL, SEND]) {
      const toggle = label === BLOCK, button = toggle ? win.checkBox : buttons.get(label);
      const key = doc.createElement(toggle ? 'input' : 'button');
      if (toggle) {
        key.type = 'checkbox'; key.setAttribute('role', 'switch');
        key.onchange = () => {
          if (!active() || !button.enabled) return;
          button.selected = key.checked;
          paintChoices();
        };
      } else {
        key.type = 'button'; key.textContent = label; key.disabled = label === SEND;
        if (reasons.includes(label)) key.setAttribute('aria-pressed', 'false');
        key.onclick = () => choose(label);
      }
      key.onfocus = key.onblur = () => {
        if (active() && button.textField) button.textField.underline = doc.activeElement === key;
      };
      controls.set(label, key); keys.append(key);
    }
    paintChoices();
    doc.body.append(keys);
    off = ctx.scope.listen(doc, 'keydown', event => {
      if (!active()) return close();
      const { key } = event;
      if (!['Escape', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' '].includes(key)) return;
      event.preventDefault(); event.stopPropagation();
      if (key === 'Escape') return close();
      const enabled = [...controls.values()].filter(button => !button.disabled);
      const index = enabled.indexOf(doc.activeElement);
      if (key === 'Enter' || key === ' ') {
        if (!event.repeat) enabled[index]?.click();
        return;
      }
      const step = event.shiftKey || key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
      enabled[index < 0 ? 0 : (index + step + enabled.length) % enabled.length].focus();
    }, true);
    if (doc.activeElement === trigger) controls.get(remaining[0] ?? CANCEL).focus();
    return { close, active, sync() { if (skin && blockStatus !== block.status) paintChoices(); } };
  } catch {
    close();
    prompt(ctx, '当前客户端无法打开举报窗口，未提交举报');
  }
}

export const REPORT_WIDTH = 80, REPORT_HEIGHT = 26;

// Fit the narrowest 208px card without splitting any reason. Use the same
// line breaks for placement, the normal card and the BP-masked copy.
export function warningStrip(warning) {
  if (!warning) return null;
  const red = warning.level === 'red', lines = [];
  if (warning.reasons.length) {
    let line = '举报理由　';
    for (const reason of warning.reasons) {
      const next = line + (line.endsWith('　') ? '' : '、') + reason;
      if (next.length > 15) { lines.push(line); line = reason; }
      else line = next;
    }
    lines.push(line);
  } else lines.push('近30天至少' + (red && !warning.shanhe ? 4 : 2) + '人举报');
  const title = red ? '红色警告' : '橙色警告';
  return { title, lines, summary: [title, ...lines].join('，'), height: 35 + 17 * lines.length,
    ink: red ? '#ff8b81' : '#ffb450', edge: red ? '#ff5349' : '#ff971f', base: red ? '#461e23' : '#472d16' };
}

export function createWarningStrip(L, parent) {
  const band = new L.Sprite(), title = new L.Text(), detail = new L.Text();
  band.name = 'sgs-report-warning';
  band.mouseEnabled = false;
  for (const field of [title, detail]) {
    field.font = 'Microsoft YaHei'; field.wordWrap = false; field.mouseEnabled = false;
    band.addChild(field);
  }
  title.pos(12, 8); title.fontSize = 15; title.bold = true;
  detail.pos(12, 31); detail.leading = 4; detail.color = '#fff3e3';
  parent.addChild(band);
  let last;
  return (strip, y, width) => {
    band.visible = Boolean(strip);
    if (!strip) return;
    band.pos(4, y);
    const signature = width + strip.summary;
    if (signature === last) return;
    last = signature;
    band.size(width - 8, strip.height - 4);
    band.graphics.clear();
    band.graphics.drawRect(0, 0, band.width, band.height, strip.base);
    band.graphics.drawRect(0, 0, 4, band.height, strip.edge);
    title.color = strip.ink; title.text = strip.title;
    detail.width = band.width - 20; detail.fontSize = width < 224 ? 12 : 13;
    detail.text = strip.lines.join('\n');
  };
}

export function createReportButton(ctx, L, parent, blacklist = false) {
  const sprite = new L.Sprite(), label = new L.Text(), keyboard = ctx.document.createElement('button');
  const theme = ctx.ui.nativeTheme;
  let report, block, name, hovered = false, dialog, pendingKey;
  sprite.name = blacklist ? 'sgs-player-blacklist' : 'sgs-player-report';
  sprite.size(REPORT_WIDTH, REPORT_HEIGHT);
  sprite.hitArea = new L.Rectangle(0, 0, REPORT_WIDTH, REPORT_HEIGHT);
  label.size(REPORT_WIDTH, REPORT_HEIGHT);
  label.mouseEnabled = false; label.font = 'Microsoft YaHei'; label.fontSize = 12;
  label.align = 'center'; label.valign = 'middle'; label.wordWrap = false;
  sprite.addChild(label); parent.addChild(sprite);
  keyboard.type = 'button'; keyboard.dataset[blacklist ? 'sgsPlayerBlacklist' : 'sgsPlayerReport'] = ''; keyboard.style.cssText = KEYBOARD_STYLE;
  ctx.document.body.append(keyboard);
  function paint() {
    if (sprite.destroyed || !(blacklist ? block : report)) return;
    const focused = ctx.document.activeElement === keyboard;
    if (blacklist) {
      const status = block.status;
      keyboard.disabled = Boolean(status);
      sprite.mouseEnabled = !keyboard.disabled;
      label.text = status === 'blocked' ? '已拉黑' : status === 'pending' ? '等待游戏' : status ? '暂不可用' : '一键拉黑';
      label.bold = true;
      label.color = keyboard.disabled ? theme.palette.muted : isLightSurface(theme.palette.surface) ? '#9b2825' : theme.palette.danger;
      sprite.ToolTip = blockLabels[status] || BLOCK_TIP;
      keyboard.setAttribute('aria-label', label.text + '，' + name + '，' + sprite.ToolTip);
      theme.surface(sprite, { hover: hovered, selected: focused, disabled: keyboard.disabled });
      return;
    }
    const status = pendingKey === report.key ? 'sending' : report.status;
    keyboard.disabled = status === 'sending' || Boolean(report.shanhe && status === 'received');
    sprite.mouseEnabled = !keyboard.disabled;
    if (report.shanhe) {
      const action = status === 'sending' ? '提交中' : status === 'received' ? '已举报' : '举报';
      label.text = (report.red ? '红标·' : '') + action;
      keyboard.setAttribute('aria-label', (report.red ? '多人举报，' : '') + action + '扮演者' + name);
    } else {
      label.text = status === 'sending' ? '提交中' : status === 'pending' ? '待录像·追加' : status === 'received' ? '已收齐·追加' : '举报';
      keyboard.setAttribute('aria-label', status ? `${name}的举报${label.text}` : '举报' + name);
    }
    label.color = report.red ? theme.palette.danger : keyboard.disabled ? theme.palette.muted : theme.palette.accent;
    theme.surface(sprite, { hover: hovered, selected: focused, disabled: keyboard.disabled });
  }
  function open() {
    if (blacklist) {
      if (block && sprite.visible && !keyboard.disabled) { block.run(); paint(); }
      return;
    }
    if (!report || !sprite.visible || keyboard.disabled || dialog?.active()) return;
    const target = report;
    dialog = openDialog(ctx, target, name, async (reasons, alsoBlock) => {
      if (target.key !== report?.key || pendingKey || target.status === 'sending' || ctx.scope.signal.aborted) return;
      const account = read(() => ctx.native.account().id);
      const current = () => account && account === read(() => ctx.native.account().id) && (!target.shanhe || target.key === report?.key);
      pendingKey = target.key; paint();
      try {
        const message = await target.submit(reasons, () => target.key === report?.key && !sprite.destroyed && sprite.visible);
        if (current()) {
          prompt(ctx, message);
          if (target.key === report?.key && !ctx.scope.signal.aborted) alsoBlock?.run();
        }
      } catch (error) {
        if (current()) prompt(ctx, error?.message || '举报提交失败，请重试');
      } finally { pendingKey = null; paint(); }
    }, keyboard);
  }
  sprite.on(L.Event.CLICK, sprite, event => { event?.stopPropagation?.(); open(); });
  sprite.on(L.Event.MOUSE_OVER, sprite, () => { hovered = true; paint(); });
  sprite.on(L.Event.MOUSE_OUT, sprite, () => { hovered = false; paint(); });
  keyboard.onclick = open;
  keyboard.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); };
  keyboard.onfocus = keyboard.onblur = paint;
  function hide() {
    dialog?.close(); dialog = null;
    hovered = false; report = block = null;
    if (!sprite.destroyed) sprite.visible = sprite.mouseEnabled = false;
    keyboard.hidden = true;
  }
  return {
    update(row, x, y) {
      if (dialog && (!dialog.active() || report?.key !== row.report.key || name !== row.name || report.reasons.join() !== row.report.reasons.join())) {
        dialog.close(); dialog = null;
      }
      dialog?.sync();
      report = row.report; block = row.warning?.block; name = row.name;
      sprite.pos(x, y); sprite.visible = true; keyboard.hidden = false;
      paint();
    },
    hide, paint,
    remove() { hide(); keyboard.remove(); if (!sprite.destroyed) sprite.destroy(true); },
  };
}
