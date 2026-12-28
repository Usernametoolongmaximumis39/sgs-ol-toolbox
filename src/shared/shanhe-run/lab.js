import { html } from './lab-data.js';

// srcdoc runs in an opaque origin. The game and model never share a bridge,
// cookies, scene references, storage, or a timer. Destroy a running batch on close.
export function openLab(doc, onClose) {
  const dialog = doc.createElement('dialog');
  dialog.setAttribute('aria-label', '山河图离线推演');
  dialog.style.cssText = 'position:fixed;inset:0;max-width:98vw;max-height:98vh;margin:auto;width:1440px;height:94vh;padding:0;border:1px solid #638278;border-radius:10px;background:#f8f7f1;overflow:hidden;z-index:2147483647';
  const head = doc.createElement('div'), close = doc.createElement('button');
  head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:5px;padding:0 12px;height:46px;font:14px system-ui;color:#f8f7f1;background:#17453e';
  head.textContent = '离线推演 4.1 · 不操作游戏';
  close.type = 'button'; close.textContent = '关闭推演';
  close.style.cssText = 'cursor:pointer;background:#f8f7f1;color:#17453e;border:0;padding:6px 10px;border-radius:5px;font:14px system-ui';
  const frame = doc.createElement('iframe');
  frame.title = '山河推演 4.1';
  frame.style.cssText = 'display:block;border:0;width:100%;height:calc(100% - 46px)';
  frame.setAttribute('sandbox', 'allow-scripts allow-downloads');
  frame.referrerPolicy = 'no-referrer';
  // Some microclient builds have an older Chromium. These polyfills stay
  // inside the sandbox and do not change the game's own JS prototypes.
  const compat = '<script>for(const p of [Array.prototype,String.prototype])if(!p.at)Object.defineProperty(p,"at",{value:function(i){return this[i<0?this.length+i:i]}});if(!Array.prototype.findLast)Object.defineProperty(Array.prototype,"findLast",{value:function(f){for(let i=this.length-1;i>=0;--i)if(f(this[i],i,this))return this[i]}});<\/script>';
  frame.srcdoc = html.replace('<head>', '<head>'+compat);
  let done = false;
  function dispose() {
    if (done) return;
    done = true;
    close.removeEventListener('click', dispose);
    dialog.removeEventListener('cancel', dispose);
    dialog.removeEventListener('close', dispose);
    frame.remove(); dialog.remove(); onClose();
  }
  close.addEventListener('click',dispose);
  dialog.addEventListener('cancel',dispose);
  dialog.addEventListener('close',dispose);
  head.append(close); dialog.append(head,frame);
  doc.body.append(dialog);
  try {
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open','');
    close.focus();
  } catch (error) { dispose(); throw error; }
  return dispose;
}
