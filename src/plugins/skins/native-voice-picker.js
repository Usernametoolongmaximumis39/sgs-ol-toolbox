import { DEATH_VOICE, loadCardSkills } from './cross-voice.js';
import { defaultNativeVoices, normalizeNativeVoices } from './native-voice.js';

const styles = `
:host{font:calc(11px + var(--sgs-font-offset,0px))/1.4 var(--sgs-font,sans-serif);color-scheme:var(--sgs-scheme,dark)}
dialog{box-sizing:border-box;width:min(390px,calc(100% - 20px));max-width:none;max-height:calc(100% - 20px);margin:auto;padding:0;overflow:hidden;border:1px solid var(--sgs-border,#665b42);border-radius:10px;background:var(--sgs-bg,#201e1a);color:var(--sgs-text,#eee3cc);box-shadow:0 18px 54px #0008;font:inherit}
dialog[open]{position:fixed;top:0;right:0;bottom:0;left:0;height:fit-content;display:flex;flex-direction:column}dialog::backdrop{background:#0008}
header,footer,.body{padding:9px 12px}header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none}header{border-bottom:1px solid var(--sgs-border,#665b42)}footer{border-top:1px solid var(--sgs-border,#665b42)}
h2,p{margin:0;overflow-wrap:anywhere}h2{font-size:1.15em}.skin,.status{color:var(--sgs-muted,#b7aa8c)}
.body{display:grid;align-content:start;gap:8px;overflow:auto;overscroll-behavior:contain;min-height:0}
.source{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:6px;white-space:nowrap}
.rows{display:grid;gap:5px}.row{display:grid;grid-template-columns:minmax(3.8em,.4fr) minmax(0,1fr) 30px;gap:5px;align-items:center}
.row label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}select.sgs-select{width:100%;min-width:0;height:30px;font:inherit}
button{height:30px;padding:0 8px;flex:none;border:1px solid var(--sgs-border,#665b42);border-radius:6px;background:var(--sgs-raised,#29251f);color:inherit;font:inherit;white-space:nowrap;cursor:pointer}button:disabled{opacity:.5;cursor:default}button:focus-visible,select:focus-visible{outline:1px solid var(--sgs-accent,#dbba70);outline-offset:1px}
.icon{display:grid;place-items:center;width:30px;padding:0}.icon svg{width:14px;height:14px}.apply{color:var(--sgs-accent,#dbba70)}
`;

const sourceKey = ({ general, skin }) => `${general}:${skin}`;
const sameVoice = (a, b) => a?.general === b.general && a.skin === b.skin && a.skill === b.skill;

export function createNativeVoicePicker(ctx, getVoice) {
  const { document: doc, window: win, scope } = ctx;
  return function open({ generalId, option, sources, value, onApply }) {
    const host = doc.createElement('div');
    host.dataset.sgsSkinNativeVoices = '';
    const toolbox = doc.querySelector('[data-sgs-toolbox="core"]');
    if (toolbox) host.style.setProperty('--sgs-font-offset', win.getComputedStyle(toolbox).getPropertyValue('--sgs-font-offset'));
    const shadow = host.attachShadow({ mode: 'open' });
    const offStyles = ctx.ui.mountStyles(shadow);
    const style = doc.createElement('style'); style.textContent = styles;
    const dialog = doc.createElement('dialog'); dialog.setAttribute('aria-labelledby', 'ol-voice-title');
    dialog.innerHTML = `<header><h2 id="ol-voice-title">选择配音</h2><button type="button" class="icon close" aria-label="关闭" title="关闭"></button></header>
      <div class="body"><p class="skin"></p><label class="source">配音来源<select class="sgs-select"></select></label><div class="rows"></div></div>
      <footer><p class="status" role="status">正在读取技能…</p><button type="button" class="apply">使用皮肤</button></footer>`;
    shadow.append(style, dialog);
    const close = dialog.querySelector('.close'), source = dialog.querySelector('.source select');
    const rows = dialog.querySelector('.rows'), status = dialog.querySelector('.status'), apply = dialog.querySelector('.apply');
    close.append(ctx.ui.icon('close'));
    dialog.querySelector('.skin').textContent = `${option.sourceName} · ${option.name}`;
    const options = new Map();
    for (const skin of [option, ...sources]) {
      const choice = { general: skin.sourceId, skin: skin.id, multi: skin.forms?.count > 1, name: `${skin.sourceName} · ${skin.name}` };
      options.set(sourceKey(choice), choice);
      const classic = { general: choice.general, skin: 0, name: `${skin.sourceName} · 经典形象` };
      options.set(sourceKey(classic), classic);
    }
    for (const [key, item] of options) source.append(new win.Option(item.name, key));
    let bindings = value && normalizeNativeVoices(value);
    const skills = new Map();
    let targets, channel, renderTicket = 0;
    function load(id) {
      if (!skills.has(id)) skills.set(id, loadCardSkills(ctx, id, { includeDerived: true }));
      return skills.get(id);
    }
    function stop() { channel?.stop?.(); channel = null; }
    function preview(id) {
      stop();
      const binding = bindings[id];
      const url = getVoice(binding);
      const sound = win.Laya?.SoundManager ?? win.laya?.SoundManager;
      if (!url || !sound?.playSound) { status.textContent = '这条配音暂不可试听。'; return; }
      status.textContent = '';
      channel = sound.playSound(url);
    }
    function draw(choice, available) {
      rows.replaceChildren();
      for (const target of [...(targets ?? []), { id: DEATH_VOICE, name: '阵亡' }]) {
        const id = target.id;
        const row = doc.createElement('div'); row.className = 'row';
        const label = doc.createElement('label'); label.textContent = target.name; label.title = target.name;
        const select = doc.createElement('select'); select.className = 'sgs-select'; select.id = `ol-voice-${id}`;
        label.htmlFor = select.id;
        const voices = id === DEATH_VOICE ? [{ id: DEATH_VOICE, name: '阵亡' }] : available;
        const choices = voices.map(voice => ({ ...choice, skill: voice.id }));
        select.append(new win.Option('保留原配音', ''));
        if (bindings[id] && !choices.some(voice => sameVoice(bindings[id], voice))) {
          const current = options.get(sourceKey(bindings[id]));
          select.append(new win.Option(current?.name ?? '已设配音', 'saved'));
          select.value = 'saved';
        }
        for (const [index, voice] of voices.entries()) {
          select.append(new win.Option(voice.name, String(index)));
          if (sameVoice(bindings[id], choices[index])) select.value = String(index);
        }
        const play = doc.createElement('button'); play.type = 'button'; play.className = 'icon';
        play.title = `试听${target.name}`; play.setAttribute('aria-label', play.title); play.append(ctx.ui.icon('play'));
        play.disabled = !bindings[id];
        select.onchange = () => {
          stop();
          if (select.value === '') delete bindings[id];
          else if (select.value !== 'saved') bindings[id] = choices[Number(select.value)];
          play.disabled = !bindings[id];
        };
        play.onclick = () => preview(id);
        row.append(label, select, play); rows.append(row);
      }
    }
    async function render() {
      const ticket = ++renderTicket;
      const choice = options.get(source.value);
      if (!choice) return;
      rows.replaceChildren();
      apply.disabled = true;
      status.textContent = '正在读取技能…';
      const [recipient, available, original] = await Promise.all([load(generalId), load(choice.general), load(option.sourceId)])
        .catch(() => [null, null, null]);
      if (!host.isConnected || ticket !== renderTicket) return;
      targets = recipient;
      bindings ??= defaultNativeVoices(option, targets, original);
      apply.disabled = !recipient || !available;
      status.textContent = !recipient || !available ? '技能目录暂不可用。' : '';
      draw(choice, available ?? []);
    }
    const release = scope.add(() => { stop(); offStyles(); host.remove(); });
    dialog.oncancel = event => { event.preventDefault(); release(); };
    dialog.onkeydown = event => { event.stopPropagation(); };
    close.onclick = release;
    apply.onclick = () => {
      try { onApply(normalizeNativeVoices(bindings)); release(); }
      catch (error) { status.textContent = error.message; }
    };
    source.onchange = () => { stop(); void render(); };
    doc.body.append(host); dialog.showModal();
    void render();
    return release;
  };
}
