import { BACKUP_LIMIT, parseLedgerBackup } from './backup.js';
import { nativeFilePicker } from '../../shared/native-file-picker.js';

export function mountLedgerRestore(ui, ctx, controller, alive) {
  const { el } = ui;
  const field = el('input'), box = el('div', 'ledger-restore');
  const message = el('p', 'muted'), actions = el('div', 'bar');
  field.type = 'file';
  field.accept = 'application/json,.json';
  field.hidden = true;
  message.setAttribute('role', 'status');
  let plan, owner, revision = 0, busy = false;
  const current = id => alive() && !!id && id === ctx.native.account().id;
  function reset(value, problem = false) {
    revision++; plan = null; field.value = '';
    actions.hidden = true; message.textContent = value;
    box.hidden = !value; box.toggleAttribute('data-problem', problem);
  }
  const picker = nativeFilePicker(ctx, field, '读取你选择的账本备份，核对归属和收支。确认后才补入缺失记录。',
    () => !busy && current(owner) ? revision : null);
  const choose = ui.button('恢复本号备份', 'download', () => {
    if (busy || !alive()) return;
    reset('');
    owner = ctx.native.account().id;
    if (!owner) { reset('请先确认登录账号。'); return; }
    void picker.open();
  });
  const apply = ui.button('确认只补缺失记录', 'check', async () => {
    if (busy) return;
    if (!plan || !current(plan.owner)) { reset('账号已变化，未写入。', true); return; }
    const value = plan;
    reset('正在核对已有记录…');
    busy = choose.disabled = true;
    try {
      const count = await controller.restoreLocal(value, alive);
      if (current(value.owner)) reset('本机补入 ' + count + ' 条，同编号跳过 ' + (value.rows.length - count) + ' 条。原有记录未被覆盖。');
    } catch (error) {
      if (current(value.owner)) reset('恢复未完成，请保留原文件。' +
        (error.name === 'QuotaExceededError' ? '本机存储空间不足，请腾出空间后重试。' : error.message), true);
    } finally {
      busy = false;
      if (alive()) choose.disabled = false;
    }
  });
  actions.append(apply, ui.button('取消恢复', null, () => reset('')));
  ui.listen(field, 'change', async () => {
    const file = picker.take(), account = owner, token = ++revision;
    if (!file || busy || !current(account)) return;
    try {
      if (file.size > BACKUP_LIMIT) throw Error('文件超过 16 MB，请在旧版按日期分次导出。');
      const data = await file.text();
      if (!current(account) || token !== revision || ctx.permissions?.has?.('files') === false) return;
      plan = parseLedgerBackup(data, account);
      message.textContent = '本号 ' + account + ' · 文件共 ' + plan.rows.length + ' 条，元宝收入 ' + plan.income +
        '，支出 ' + plan.expense + '。只补入本机缺失记录，同编号跳过。请只恢复本人导出的文件。新版不上传恢复项，回退旧版前请先关闭账本同步。';
      actions.hidden = !plan.rows.length; box.hidden = false;
    } catch (error) {
      if (current(account) && token === revision) reset(error.message, true);
    }
  });
  box.append(message, actions);
  reset('');
  return { choose, field, box, pending: () => busy, accountChanged(id) {
    if (owner && owner !== id) { owner = null; reset(''); }
  } };
}
