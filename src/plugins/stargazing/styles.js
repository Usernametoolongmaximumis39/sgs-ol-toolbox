export const STYLES = `
:host{color-scheme:var(--sgs-scheme,dark)}
[hidden]{display:none!important}
*,*::before,*::after{box-sizing:border-box}
dialog{width:min(1000px,calc(100% - 24px));max-width:none;max-height:calc(100% - 24px);height:min(742px,calc(100% - 24px));padding:0;border:1px solid var(--sgs-border);border-radius:var(--sgs-radius,12px);background:var(--sgs-bg);color:var(--sgs-text);font:calc(13px + var(--sgs-font-offset,0px))/1.55 var(--sgs-font,sans-serif);box-shadow:0 16px 58px #0008;overflow:hidden}
dialog[open]{display:flex;flex-direction:column}
dialog::backdrop{background:#090b0fb0}
header{flex:none;display:grid;grid-template-columns:1fr minmax(330px,48%);align-items:center;gap:7px 14px;padding:13px 16px 10px;border-bottom:1px solid var(--sgs-border);background:linear-gradient(var(--sgs-raised),var(--sgs-surface))}
.heading{display:flex;align-items:center;gap:8px;min-width:0}
h1{display:flex;align-items:center;gap:8px;min-width:0;margin:0 auto 0 0;font-size:1.35em;line-height:1.2;font-weight:650;color:var(--sgs-accent)}
h1 svg{width:1.1em;height:1.1em;flex:none}
button.icon{display:grid;place-items:center;flex:0 0 34px;width:34px;height:34px;margin:0;padding:0;border:1px solid var(--sgs-border);border-radius:7px;background:var(--sgs-surface);color:var(--sgs-text);cursor:pointer}
button.icon svg{width:17px;height:17px}
button.icon:hover:not(:disabled){color:var(--sgs-accent);border-color:var(--sgs-accent)}
button.icon:disabled{opacity:.5;cursor:wait}
:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px}
.filters{display:grid;grid-template-columns:minmax(0,1fr) minmax(100px, .35fr);gap:8px}
.filters input,.filters select{width:100%;font-size:inherit;border-color:var(--sgs-border)}
.meta{color:var(--sgs-muted);font-size:.88em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.content{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:12px 16px 15px}
.content p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.content .message{padding:12px 0;color:var(--sgs-muted)}
.content .error{padding:0 0 12px;color:var(--sgs-danger)}
.content section+section{margin-top:22px}
h2{margin:0 0 6px;font-size:1.12em;color:var(--sgs-accent);overflow-wrap:anywhere}
.heading{grid-column:1/-1;grid-row:1}
.filters{grid-column:2;grid-row:2}
.meta{grid-column:1;grid-row:2}
button{font:inherit}
.bar{display:flex;gap:6px 10px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
h2{margin:0;font-size:1.22em;font-weight:650;letter-spacing:.04em}
.bar:before{content:"";width:3px;height:1em;border-radius:4px;background:var(--sgs-accent)}
.tag,time,.limit{color:var(--sgs-muted);font-size:.9em}
.tag{padding:0 6px;background:var(--sgs-raised);border-radius:4px}
time{margin-left:auto;font-variant-numeric:tabular-nums;white-space:nowrap}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16em),1fr));gap:8px}
.entry{display:flex;text-align:left;gap:11px;padding:10px;align-items:center;min-width:0;cursor:pointer;color:inherit;border:1px solid transparent;border-radius:9px;background:linear-gradient(110deg,var(--sgs-raised),var(--sgs-surface));box-shadow:inset 0 1px 0 #ffffff09}
.entry:hover,.entry:focus-visible{border-color:var(--sgs-accent)}
.copy{display:grid;min-width:0;overflow-wrap:anywhere;line-height:1.5;gap:2px}
.copy strong{font-weight:600;font-size:1.04em}
.copy .new{display:inline-block;margin-right:.45em;padding:0 .38em;border-radius:4px;vertical-align:1px;font-size:.8em;color:var(--sgs-accent);background:var(--sgs-bg);white-space:nowrap}
.price{color:var(--sgs-accent);font-variant-numeric:tabular-nums}
.thumb,.art{display:grid;place-items:center;flex:none;position:relative;overflow:hidden;border-radius:7px;color:var(--sgs-muted)}
.thumb{width:4.65em;height:4.65em;background:#0002}
.thumb svg,.art svg{width:2em;height:2em}
.thumb img,.art img{width:100%;height:100%;object-fit:contain;display:block}
.illustrated:not(.missing) svg{display:none}
.illustrated:not(.missing){background:transparent}
.art.missing{min-height:6em}
.art img{height:auto;max-height:58vh}
.price .thumb{width:1.3em;height:1.3em;display:inline-grid;vertical-align:middle;margin-right:4px;border-radius:2px}
.price .thumb.missing{display:none}
.preview{width:min(620px,calc(100% - 24px));height:fit-content;overflow:auto;padding:18px}
.preview[open]{display:block}
.preview button{position:sticky;top:0;float:right;z-index:1}
.detail{overflow-wrap:anywhere}
.detail h2{margin:6px 0 12px;max-width:calc(100% - 40px)}
.detail p{margin:4px 0}
.gallery{display:grid;gap:14px;clear:both;padding-top:12px}
figure{display:grid;justify-items:center;margin:0;gap:5px}
figcaption{color:var(--sgs-muted)}
a{color:var(--sgs-accent);text-underline-offset:2px}
footer{flex:none;padding:8px 16px;border-top:1px solid var(--sgs-border);background:var(--sgs-surface);font-size:.85em;color:var(--sgs-muted);overflow-wrap:anywhere}
footer a{white-space:nowrap}
@media(min-width:700px){
  header{grid-template-columns:1fr minmax(310px,48%) 78px}
  .filters{grid-row:1;z-index:1}
  .meta{grid-column:1/-1}
}
@media(max-width:699px){
  header{display:flex;flex-direction:column;align-items:stretch}
  header,footer{padding-left:11px;padding-right:11px}
  .content{padding:10px 11px}
  .filters{grid-template-columns:minmax(0,1fr) 7.5em}
}
@media(max-width:380px){
  time{margin-left:0;flex-basis:100%}
  .entry{gap:8px;padding:8px}
}
@media(max-width:340px){
  .filters{grid-template-columns:minmax(0,1fr) 7em}
  .filters select{padding-left:6px}
  footer{font-size:.78em}
}
@media(max-height:350px){
  header{gap:4px;padding-top:5px;padding-bottom:5px}
  footer{padding-top:4px;padding-bottom:4px}
}
`;
