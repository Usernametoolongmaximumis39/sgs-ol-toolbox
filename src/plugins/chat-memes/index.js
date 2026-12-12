import { MEMES, sendMeme } from './memes.js';

export const manifest = {
  id: 'chat-memes', name: '聊天热梗', version: '0.1.3', apiVersion: 1, contractVersion: 1,
  minCoreVersion: '0.6.185',
  description: '将新三国热梗一键发送到当前游戏聊天。',
  releaseNotes: '提供 55 条纯文字热梗。发送前检查聊天窗口与草稿，发送结果以游戏提示为准。',
  icon: { paths: ['M4 5h16v10H9l-5 4V5Z'] },
  priority: 30400, categories: ['tools'],
};

const styles = `
.sgs-chat-memes{min-width:0;color:var(--sgs-text);font:12px/1.6 var(--sgs-font,sans-serif)}
.sgs-chat-memes p{margin:0 0 10px;overflow-wrap:anywhere}
.sgs-chat-memes .memes-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(170px,100%),1fr));gap:6px;max-height:320px;overflow:auto;padding:2px}
.sgs-chat-memes button{width:100%;min-width:0;min-height:30px;padding:5px 9px;border:1px solid var(--sgs-border);border-radius:7px;background:var(--sgs-raised);color:var(--sgs-text);font:inherit;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sgs-chat-memes button:hover{border-color:var(--sgs-accent);color:var(--sgs-accent)}
.sgs-chat-memes button:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:1px}
`;

const messages = {
  'no-chat': '请先打开游戏聊天窗口并确认频道。',
  'has-draft': '请先处理游戏聊天输入框中的草稿。',
  'no-send': '当前聊天窗口暂不支持发送热梗。',
  error: '调用游戏聊天失败。',
};

export function activate(ctx) {
  ctx.ui.registerPanel({
    id: 'main', category: 'tools', title: '新三国热梗',
    render(container) {
      const doc = ctx.document;
      const root = doc.createElement('section');
      root.className = 'sgs-chat-memes';
      const style = doc.createElement('style');
      style.textContent = styles;
      const intro = doc.createElement('p');
      intro.textContent = '打开游戏聊天并确认频道后，点击台词即可发送。';
      const grid = doc.createElement('div');
      grid.className = 'memes-grid';
      for (const [index, text] of MEMES.entries()) {
        const button = doc.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.title = '发送到当前频道 · ' + text;
        button.dataset.meme = index;
        grid.append(button);
      }
      const stop = ctx.scope.listen(grid, 'click', event => {
        const button = event.target.closest?.('button[data-meme]');
        if (!button || !grid.contains(button)) return;
        const error = sendMeme(ctx, MEMES[Number(button.dataset.meme)]);
        if (error) ctx.notify?.(messages[error]);
      });
      root.append(style, intro, grid);
      container.append(root);
      return () => { stop(); root.remove(); };
    },
  });
}

export default { manifest, activate };