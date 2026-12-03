import {
  DAILY_LIMIT, STATE_KEY, addCodes, boundToday, dayKey, emptyState, markBound, normalizeCode,
  normalizeState, pendingCodes, pendingText, remainingToday, removeCode, shareText, unmarkBound,
} from './bind-lib.js';

/** 契约 v1 图标路径：一枚票 + 一条绑带，避免依赖核心未公开的图标名。 */
const ICON = Object.freeze({
  paths: Object.freeze([
    'M4 6h16a2 2 0 0 1 2 2v3a2.5 2.5 0 0 0 0 5v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2a2.5 2.5 0 0 0 0-5V8a2 2 0 0 1 2-2Z',
    'M9 6v14',
  ]),
});

const STYLES = `
.invite-bind{display:flex;flex-direction:column;gap:10px;min-width:0;color:var(--sgs-text,#eee3cc);
  font:12px/1.6 var(--sgs-font,"Microsoft YaHei",sans-serif)}
.invite-bind h4{margin:0;font-size:12.5px;font-weight:600;color:var(--sgs-text,#eee3cc)}
.invite-bind p{margin:0;color:var(--sgs-muted,#b7aa8c)}
.invite-bind label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--sgs-muted,#b7aa8c)}
.invite-bind input,.invite-bind textarea{box-sizing:border-box;width:100%;padding:5px 8px;border-radius:6px;
  border:1px solid var(--sgs-border,#685535);background:var(--sgs-surface,#252721);color:var(--sgs-text,#eee3cc);
  font:inherit;letter-spacing:.06em}
.invite-bind input:focus-visible,.invite-bind textarea:focus-visible{outline:2px solid var(--sgs-accent,#d7b66d);outline-offset:1px}
.invite-bind textarea{min-height:56px;resize:vertical;letter-spacing:0}
.invite-bind .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.invite-bind button{display:inline-flex;align-items:center;gap:5px;min-height:28px;padding:3px 9px;
  border:1px solid var(--sgs-border,#685535);border-radius:6px;cursor:pointer;
  background:linear-gradient(var(--sgs-raised,#2f3229),var(--sgs-surface,#252721));color:var(--sgs-text,#eee3cc);font:inherit}
.invite-bind button:hover{border-color:var(--sgs-accent,#d7b66d);color:var(--sgs-accent,#d7b66d)}
.invite-bind button:focus-visible{outline:2px solid var(--sgs-accent,#d7b66d);outline-offset:2px}
.invite-bind button[data-primary]{border-color:var(--sgs-accent,#d7b66d);color:var(--sgs-accent,#d7b66d)}
.invite-bind button:disabled{opacity:.45;cursor:not-allowed}
.invite-bind ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}
.invite-bind li{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:4px 6px;border-radius:6px;
  background:color-mix(in srgb,var(--sgs-surface,#252721) 88%,#fff 12%)}
.invite-bind code{font-family:ui-monospace,Consolas,monospace;letter-spacing:.08em}
.invite-bind .done code{color:var(--sgs-muted,#b7aa8c);text-decoration:line-through}
.invite-bind .status{color:var(--sgs-accent,#d7b66d)}
.invite-bind .empty{color:var(--sgs-muted,#b7aa8c)}
`;

export const manifest = {
  id: 'invite-bind',
  name: '互绑笔记',
  version: '0.1.0',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.5.0',
  description: '周年臻礼互绑的本地记账：存自己的绑定码、粘贴别人的码、按每天 3 次算还能绑谁，一键复制互绑宣言',
  releaseNotes: '首次发布：本地互绑记账与文本生成。不联网、不读游戏界面、不自动操作。',
  icon: ICON,
  priority: 46000,
  categories: ['tools'],
};

export default {
  manifest,
  activate(ctx) {
    const read = () => normalizeState(ctx.storage.get(STATE_KEY, null));
    const write = state => ctx.storage.set(STATE_KEY, state);

    const copy = async text => {
      try {
        if (ctx.window?.navigator?.clipboard?.writeText) {
          await ctx.window.navigator.clipboard.writeText(text);
          return true;
        }
      } catch {}
      try {
        const area = ctx.document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        (ctx.document.body || ctx.document.documentElement).append(area);
        area.select();
        const ok = ctx.document.execCommand?.('copy') ?? false;
        area.remove();
        return Boolean(ok);
      } catch {
        return false;
      }
    };

    ctx.ui.registerPanel({
      id: 'main',
      category: 'tools',
      priority: 46000,
      title: '互绑笔记本',
      render(container) {
        const doc = ctx.document;
        const root = doc.createElement('section');
        root.className = 'invite-bind';

        const hint = doc.createElement('p');
        hint.textContent = `记录只在你这台机器上。规则：每人每天最多绑 ${DAILY_LIMIT} 个码，活动期间同一个码只能绑一次。`;

        // 我的码
        const mineLabel = doc.createElement('label');
        mineLabel.textContent = '我的绑定码';
        const mineInput = doc.createElement('input');
        mineInput.type = 'text';
        mineInput.maxLength = 8;
        mineInput.spellcheck = false;
        mineInput.autocomplete = 'off';
        mineInput.placeholder = '例如 ATDURWTS';
        const mineRow = doc.createElement('div');
        mineRow.className = 'row';
        const mineSave = doc.createElement('button');
        mineSave.type = 'button';
        mineSave.dataset.primary = '1';
        mineSave.textContent = '保存';
        const mineNotice = doc.createElement('span');
        mineNotice.className = 'status';
        mineRow.append(mineSave, mineNotice);
        mineLabel.append(mineInput, mineRow);

        // 粘贴别人的码
        const pasteLabel = doc.createElement('label');
        pasteLabel.textContent = '粘贴别人的绑定码（可多行、可整段聊天记录）';
        const pasteArea = doc.createElement('textarea');
        pasteArea.placeholder = 'ATDURWTS\nABC12345';
        const pasteRow = doc.createElement('div');
        pasteRow.className = 'row';
        const pasteAdd = doc.createElement('button');
        pasteAdd.type = 'button';
        pasteAdd.textContent = '解析并加入';
        const pasteNotice = doc.createElement('span');
        pasteNotice.className = 'status';
        pasteRow.append(pasteAdd, pasteNotice);
        pasteLabel.append(pasteArea, pasteRow);

        // 状态 + 操作
        const status = doc.createElement('p');
        status.className = 'status';
        const actions = doc.createElement('div');
        actions.className = 'row';
        const copyShare = doc.createElement('button');
        copyShare.type = 'button';
        copyShare.textContent = '复制互绑宣言';
        const copyPending = doc.createElement('button');
        copyPending.type = 'button';
        copyPending.textContent = '复制待绑清单';
        const actionNotice = doc.createElement('span');
        actionNotice.className = 'status';
        actions.append(copyShare, copyPending, actionNotice);

        const listTitle = doc.createElement('h4');
        listTitle.textContent = '我的清单';
        const list = doc.createElement('ul');
        const emptyLine = doc.createElement('p');
        emptyLine.className = 'empty';
        emptyLine.textContent = '还没有别人的码。';

        root.append(hint, mineLabel, pasteLabel, status, actions, listTitle, list, emptyLine);
        container.append(root);

        let state = read();

        const renderList = () => {
          const today = dayKey();
          status.textContent = `今天已绑 ${boundToday(state, today)}/${DAILY_LIMIT} · 剩余 ${remainingToday(state, today)} 个名额`
            + ` · 待绑 ${pendingCodes(state).length} 个`;
          list.replaceChildren();
          for (const item of state.codes) {
            const row = doc.createElement('li');
            if (item.boundAt) row.className = 'done';
            const code = doc.createElement('code');
            code.textContent = item.code;
            const note = doc.createElement('span');
            note.className = 'empty';
            note.textContent = item.boundAt ? `已绑 ${item.boundAt}` : '待绑';
            const bind = doc.createElement('button');
            bind.type = 'button';
            bind.textContent = item.boundAt ? '撤销' : '标记已绑';
            bind.disabled = !item.boundAt && remainingToday(state, today) <= 0;
            if (!item.boundAt && bind.disabled) bind.title = '今天 3 个名额已用完';
            const remove = doc.createElement('button');
            remove.type = 'button';
            remove.textContent = '删除';
            row.append(code, note, bind, remove);
            ctx.scope.listen(bind, 'click', () => {
              if (item.boundAt) unmarkBound(state, item.code);
              else markBound(state, item.code, dayKey());
              write(state);
              renderList();
            });
            ctx.scope.listen(remove, 'click', () => {
              removeCode(state, item.code);
              write(state);
              renderList();
            });
            list.append(row);
          }
          emptyLine.hidden = state.codes.length > 0;
          copyPending.disabled = pendingCodes(state).length === 0;
        };

        ctx.scope.listen(mineSave, 'click', () => {
          const code = normalizeCode(mineInput.value);
          if (!code) {
            mineNotice.textContent = '要是 8 位字母数字（至少含一个字母）';
            return;
          }
          state = { ...state, myCode: code };
          write(state);
          mineInput.value = code;
          mineNotice.textContent = `已保存 ${code}`;
          renderList();
        });

        ctx.scope.listen(pasteAdd, 'click', () => {
          const result = addCodes(state, pasteArea.value);
          if (result.added.length) {
            write(state);
            pasteArea.value = '';
            pasteNotice.textContent = `加入 ${result.added.length} 个`
              + (result.duplicates ? `，跳过 ${result.duplicates} 个已有的` : '');
            renderList();
          } else {
            pasteNotice.textContent = state.codes.length && !result.duplicates
              ? '没找到 8 位的绑定码'
              : `没有新增（${result.duplicates} 个已经在清单里）`;
          }
        });

        ctx.scope.listen(copyShare, 'click', async () => {
          const ok = await copy(shareText(state, dayKey()));
          actionNotice.textContent = ok ? '互绑宣言已复制' : '复制失败，请手动选中复制';
        });

        ctx.scope.listen(copyPending, 'click', async () => {
          const ok = await copy(pendingText(state));
          actionNotice.textContent = ok ? '待绑清单已复制' : '复制失败，请手动选中复制';
        });

        mineInput.value = state.myCode || '';
        renderList();
        return ctx.scope.add(() => root.remove());
      },
    });
  },
};
