export const STYLES = `
:host{color-scheme:var(--sgs-scheme,dark)}
[hidden]{display:none!important}
*,*::before,*::after{box-sizing:border-box}
dialog{width:min(1540px,calc(100% - 24px));max-width:none;max-height:calc(100% - 24px);height:min(1080px,calc(100% - 24px));padding:0;border:1px solid var(--sgs-border);border-radius:var(--sgs-radius,12px);background:var(--sgs-bg);color:var(--sgs-text);font:calc(13px + var(--sgs-font-offset,0px))/1.55 var(--sgs-font,sans-serif);box-shadow:0 16px 58px #0008;overflow:hidden}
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
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17em),1fr));gap:8px}
.entry{display:flex;text-align:left;gap:11px;padding:10px;align-items:center;min-width:0;cursor:pointer;color:inherit;border:1px solid transparent;border-radius:9px;background:linear-gradient(110deg,var(--sgs-raised),var(--sgs-surface));box-shadow:inset 0 1px 0 #ffffff09}
.entry:hover,.entry:focus-visible{border-color:var(--sgs-accent)}
.copy{display:grid;min-width:0;overflow-wrap:anywhere;line-height:1.5;gap:2px}
.copy strong{font-weight:600;font-size:1.04em}
.copy .new,.pool-name .new{display:inline-block;margin-right:.45em;padding:0 .38em;border-radius:4px;vertical-align:1px;font-size:.8em;color:var(--sgs-accent);background:var(--sgs-bg);white-space:nowrap}
.price{color:var(--sgs-accent);font-variant-numeric:tabular-nums}
.thumb,.art{display:grid;place-items:center;flex:none;position:relative;overflow:hidden;border-radius:7px;color:var(--sgs-muted)}
.thumb{width:5.4em;height:5.4em;background:#0002}
.thumb svg,.art svg{width:2em;height:2em}
.thumb img,.art img{width:100%;height:100%;object-fit:contain;display:block}
.illustrated:not(.missing) svg{display:none}
.illustrated:not(.missing){background:transparent}
.art.missing{min-height:6em}
.art img{height:auto;max-height:73vh}
.price .thumb{width:1.3em;height:1.3em;display:inline-grid;vertical-align:middle;margin-right:4px;border-radius:2px}
.price .thumb.missing{display:none}
.preview{width:min(850px,calc(100% - 24px));height:fit-content;overflow:auto;padding:18px}
.preview[open]{display:block}
.preview button{position:sticky;top:0;float:right;z-index:1}
.detail{overflow-wrap:anywhere}
.detail h2{margin:6px 0 12px;max-width:calc(100% - 40px)}
.detail p{margin:4px 0}
.gallery{display:grid;gap:14px;clear:both;padding-top:12px}
.grid.prize-list{grid-template-columns:minmax(0,1fr);gap:5px}
.pool{display:grid;grid-template-columns:8em minmax(0,1fr);align-items:center;gap:10px;background:linear-gradient(110deg,var(--sgs-raised),var(--sgs-surface));border-radius:9px;padding:8px 12px}
.pool-name{display:flex;flex-direction:column;align-items:center;gap:3px;color:var(--sgs-accent);text-align:center;overflow-wrap:anywhere}
.pool .pool-name .thumb{width:3.4em;height:3.4em;background:transparent}
.pool-name .thumb.missing{display:none}
.skin-owner:before{content:' · '}
.avatars{display:grid;gap:6px}
.pool .entry{padding:6px;gap:10px;background:transparent;box-shadow:none}
.pool .entry:hover,.pool .entry:focus-visible{background:var(--sgs-raised)}
.pool .thumb{width:clamp(60px,6vw,94px);height:clamp(60px,6vw,94px)}
.pool .price{font-size:.88em}
@media(max-width:1050px){
  .pool{grid-template-columns:minmax(0,1fr);gap:4px;padding:7px}
  .pool-name{flex-direction:row;text-align:left;padding-left:5px}
  .pool .pool-name .thumb{width:2.3em;height:2.3em}
}
@media(max-width:850px){
  .pool .entry{flex-direction:column;align-items:center;text-align:center;gap:5px;padding:3px 0}
  .pool .thumb{width:min(100%,76px);height:auto;aspect-ratio:1}
  .pool .copy{line-height:1.3;max-width:100%}
  .avatars{gap:3px}
  .skin-owner{display:block}
  .skin-owner:before{content:none}
}
@media(max-width:360px){
  .pool .copy strong{font-size:min(1em,4.15vw)}
}
figure{display:grid;justify-items:center;margin:0;gap:5px}
figcaption{color:var(--sgs-muted)}
a{color:var(--sgs-accent);text-underline-offset:2px}
footer{flex:none;padding:8px 16px;border-top:1px solid var(--sgs-border);background:var(--sgs-surface);font-size:.85em;color:var(--sgs-muted);overflow-wrap:anywhere}
footer a{white-space:nowrap}
@media(min-width:700px){
  header{grid-template-columns:1fr minmax(310px,48%) 78px}
  .filters{grid-row:1;z-index:1}
  header .meta{grid-column:1/3;padding-right:clamp(160px,22vw,280px)}
  .jump{grid-column:2/-1;grid-row:2;justify-self:end;width:clamp(220px,28vw,350px)}
}
@media(min-width:900px){
  dialog{font-size:calc(15px + var(--sgs-font-offset,0px))}
}
@media(max-width:699px){
  .jump{width:100%;min-width:0}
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
