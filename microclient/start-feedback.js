import { BETA } from '../src/core/distribution.js';
import { mountFeedbackCenter } from '../src/ui/feedback-center.js';

const styles = `
:host{display:block;max-width:1080px;width:100%;align-self:center;--gold:#e9c785;--dim:#bfaf94;--line:#a5845038;font:13px/1.6 "Microsoft YaHei",sans-serif;color:#efdfbe;color-scheme:dark}
*,*::before,*::after{box-sizing:border-box}
[hidden]{display:none!important}
h1,h2,p{margin:0}
h1{font-size:19px;letter-spacing:.03em;color:#f5e1b8}
p,small{color:var(--dim);font-size:12px}
svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;fill:none}
.row,.line{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.line{border-bottom:1px solid var(--line)}
.grid{display:grid;grid-template-columns:minmax(0,1.85fr) minmax(240px,1fr);align-items:start;gap:14px}
section,aside{padding:18px 20px;border-radius:13px;border:1px solid #80643d80;box-shadow:0 10px 28px #0002;background:linear-gradient(145deg,#2b231afb,#1c1813f7)}
aside{background:linear-gradient(140deg,#352919f7,#201b16f7)}
hr{border:none;border-top:1px solid var(--line);margin:16px 0}
button,input,textarea{font:inherit;color:inherit}
button{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid #745a36;border-radius:7px;background:#352a1e;color:var(--gold);white-space:nowrap}
button:hover:not(:disabled){filter:brightness(1.18)}
.primary{background:linear-gradient(110deg,#f0d29a,#cfa260);color:#271d10;font-weight:600}
:focus{outline:1px solid #d7af69;outline-offset:2px}
textarea,input,p,#files{user-select:text}
.ok{color:#a8dcb9}.bad{color:#ffad98}.kicker{color:var(--gold)}
#center h2,#center aside h2{font-size:15px}
#center fieldset{gap:13px}
#center section>div+form{margin-top:14px}
#center #choices,#center input,#center textarea{background:#16120e}
#center #choices button{font-size:13px;color:#d7c6aa;padding:7px}
#center #choices button[aria-pressed=true]{color:#ffe2a9;background:#493722}
#center #plugins button{color:#eddfc4;padding:6px 9px}
#center textarea{min-height:82px;padding:9px 11px}
#center #plugins{max-height:150px}
#center #privacy,#center aside p,#center details{font-size:12px}
#center #send{padding:9px}
#center #ticket{color:var(--gold)}
#center textarea::placeholder,#center input::placeholder{color:#ad9c7e}
#center #gate{padding-bottom:10px}
#center #result h2{font-size:21px}
#center #choices button{font-size:13px}
@media(min-width:761px) and (max-height:860px){
  #center section{padding:12px 18px}
  #center fieldset{gap:9px}
  #center section>div+form{margin-top:9px}
  #center #choices,#center #message,#center #filter{margin-top:4px}
  #center #plugins{max-height:112px;margin-top:4px}
  #center #plugins button{padding-block:4px}
  #center #message{height:80px}
  #center #add,#center #retry,#center #filter{padding-block:5px}
  #center #gate{padding-bottom:7px}
  #center #files button{padding-block:3px}
}
#center section,#center aside{overflow-wrap:anywhere}
@media(max-width:760px){.grid{grid-template-columns:minmax(0,1fr)}section,aside{padding:14px}}
@media(max-height:600px){#center #plugins{max-height:108px}#center fieldset{gap:9px}}
`;

// The accounts renderer is serialized separately. Its start page sends this
// local event only on entry, so boot and tab refreshes never start a review.
export function installStartFeedback(doc, call) {
  let view, recheck;
  doc.addEventListener('sgs-start-feedback', event => {
    const target = event.target;
    if (!target.matches?.('.sgs-start-page [data-sp-feedback-center]')) return;
    if (view !== target) {
      view = target;
      const shadow = view.attachShadow({ mode: 'open' });
      shadow.innerHTML = '<style>' + styles + '</style><div id="center"></div>';
      const center = shadow.getElementById('center');
      const restart = () => {
        recheck = mountFeedbackCenter(center, {
          desktop: true, restart,
          async getSnapshot() {
            const [{ script }, library] = await Promise.all([
              call({ action: 'core:status' }),
              call({ action: 'desktop:plugins', operation: 'snapshot' }),
            ]);
            if (!script?.version || !Array.isArray(library?.plugins)) throw Error('无法读取本机版本');
            return {
              version: script.version + (BETA ? '-beta-' : '-') + script.edition,
              plugins: library.plugins.map(({ id, name, version }) => [id, name, version]),
            };
          },
          async request(path, data) {
            const operation = path === '/status' ? 'status' : data ? 'submit' : 'versions';
            const result = await call({ action: 'desktop:feedback-center', operation, data });
            if (result.status !== 200) throw Object.assign(Error('反馈请求失败'), {status: result.status});
            return result.body;
          },
        });
      };
      restart();
    } else recheck();
    const heading = view.shadowRoot.querySelector('#head');
    if (!heading.closest('[hidden]')) {
      heading.tabIndex = -1;
      heading.focus({preventScroll:true});
    } else view.shadowRoot.querySelector('#result:not([hidden]) #again, #progress:not([hidden]) #poll')?.focus();
  });
}
