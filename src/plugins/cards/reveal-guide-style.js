export const GUIDE_STYLE = `
.sgs-card-guide{--pad:20px;--small:calc(12px + var(--sgs-font-offset,0px));--line:var(--sgs-border);
  box-sizing:border-box;position:fixed;inset:0;z-index:2147483500;margin:auto;padding:0;
  width:min(1032px,calc(100vw - 32px));max-width:none;max-height:calc(100vh - 32px);
  overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;color-scheme:var(--sgs-scheme,dark);
  border:1px solid var(--sgs-border);border-radius:var(--sgs-radius,12px);background:var(--sgs-bg);
  color:var(--sgs-text);box-shadow:0 18px 70px #0008;font:calc(13px + var(--sgs-font-offset,0px))/1.55 var(--sgs-font,sans-serif);
  font-variant-numeric:tabular-nums;text-align:left}
.sgs-card-guide[open]{display:flex;flex-direction:column}
@supports(color:color-mix(in srgb,black,white)){.sgs-card-guide{--line:color-mix(in srgb,var(--sgs-border) 60%,transparent)}}
.sgs-card-guide::backdrop{background:rgba(6,7,10,.68);backdrop-filter:blur(4px)}
.sgs-card-guide *{box-sizing:border-box}
.sgs-card-guide button{font:inherit;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:5px 12px;min-height:32px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--sgs-muted);cursor:pointer}
.sgs-card-guide button:disabled{cursor:default;opacity:.65}
.sgs-card-guide button:enabled:hover{background:var(--sgs-raised);color:var(--sgs-text)}
.sgs-card-guide :focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px}
.sgs-card-guide header,.sgs-card-guide footer,.rg-toolbar,.rg-caption,.rg-sample{display:flex;align-items:center;gap:10px}
.sgs-card-guide header,.sgs-card-guide footer{flex:none;padding:12px var(--pad);background:var(--sgs-surface)}
.sgs-card-guide header{border-bottom:1px solid var(--line)}
.sgs-card-guide header>.sgs-line-icon{width:22px;height:22px;color:var(--sgs-accent)}
.sgs-card-guide h2{margin:0;font-size:calc(17px + var(--sgs-font-offset,0px));letter-spacing:.04em;font-weight:600}
.sgs-card-guide [data-guide-action=close]{margin-left:auto;padding:0;width:32px}
.sgs-card-guide [data-guide-action=close] svg{width:20px;height:20px}
.rg-body{display:grid;grid-template-columns:minmax(0,1fr) 286px;gap:24px;min-height:0;overflow:auto;overscroll-behavior:contain;padding:var(--pad)}
.rg-preview,.rg-controls{min-width:0}
.rg-toolbar{justify-content:space-between;margin-bottom:12px}
.sgs-card-guide .sgs-segments{background:var(--sgs-surface);padding:3px}
.sgs-card-guide .sgs-segments button{flex:1;min-width:0;padding:4px 6px;min-height:30px}
.sgs-card-guide .rg-toolbar .sgs-segments button{min-width:58px;font-size:var(--small)}
.sgs-card-guide .sgs-segments button[aria-pressed=true],.sgs-card-guide [data-guide-action=compare][aria-pressed=true]{
  background:var(--sgs-raised);background:color-mix(in srgb,var(--sgs-accent) 12%,var(--sgs-surface));
  border-color:var(--sgs-border);font-weight:600;color:var(--sgs-accent);box-shadow:0 1px 3px #0002}
.sgs-card-guide [data-guide-action=compare]{border-color:var(--line);min-width:8.5em;color:var(--sgs-text);font-size:var(--small)}
.sgs-card-guide-table{position:relative;width:100%;padding-bottom:57.5%;border-radius:8px;overflow:hidden;isolation:isolate;
  background:linear-gradient(160deg,var(--sgs-raised),var(--sgs-surface));box-shadow:0 0 0 1px var(--line)}
.rg-stage{position:absolute;top:0;left:0;transform-origin:0 0;user-select:none}
.sgs-card-guide-table.rg-pair{padding-bottom:76%}
.rg-stage img{display:block;position:absolute;pointer-events:none}
.rg-stage .sgs-card-seat-reveal:focus-visible{outline:2px solid white;outline-offset:2px}
.rg-samples{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 22px;margin-top:12px}
.rg-sample{min-width:0;user-select:none;white-space:nowrap}
.rg-sample b{color:var(--sgs-accent);min-width:3.2em;text-align:right;font-weight:600}
.rg-sample input{cursor:pointer;flex:1;appearance:none;-webkit-appearance:none;min-width:0;margin:0;padding:0;height:30px;
  background:linear-gradient(to right,var(--sgs-accent) var(--progress),var(--sgs-border) var(--progress)) center / 100% 4px no-repeat}
.rg-sample input::-webkit-slider-thumb{-webkit-appearance:none;width:15px;height:15px;border:2px solid var(--sgs-bg);border-radius:50%;background:var(--sgs-accent);box-shadow:0 0 0 1px var(--sgs-accent),0 2px 5px #0005}
.rg-sample input::-moz-range-thumb{width:12px;height:12px;border:2px solid var(--sgs-bg);border-radius:50%;background:var(--sgs-accent);box-shadow:0 0 0 1px var(--sgs-accent)}
.sgs-card-guide .rg-sample input:focus{outline:none}
.rg-sample input:focus::-webkit-slider-thumb{box-shadow:0 0 0 1px var(--sgs-accent),0 0 0 3px var(--sgs-bg),0 0 0 4px var(--sgs-accent)}
.rg-sample input:focus::-moz-range-thumb{box-shadow:0 0 0 1px var(--sgs-accent),0 0 0 3px var(--sgs-bg),0 0 0 4px var(--sgs-accent)}
.rg-summary,.rg-step p,.rg-notice{color:var(--sgs-muted);font-size:var(--small);line-height:1.65}
.rg-controls{display:flex;flex-direction:column;justify-content:space-evenly;border-left:1px solid var(--line);padding-left:24px}
.rg-step{padding:18px 0}.rg-step+.rg-step{border-top:1px solid var(--line)}
.rg-caption{margin-bottom:10px}.rg-caption strong{font-size:1.08em;font-weight:600}
.rg-caption b{font:italic 600 1.35em/1 Georgia,serif;color:var(--sgs-accent)}
.rg-caption input.sgs-switch{margin-left:auto}
.rg-step p{margin:8px 0 0;text-wrap:pretty}
.sgs-card-guide [data-guide-action=suggest]{padding:4px 0;margin-top:4px;color:var(--sgs-accent);font-size:var(--small);white-space:normal;text-align:left}
.sgs-card-guide [data-guide-action=suggest]:enabled::after{content:'→'}
.sgs-card-guide [data-guide-action=suggest]:enabled:hover{background:transparent;text-decoration:underline}
.sgs-card-guide footer{justify-content:flex-end;border-top:1px solid var(--line)}
.sgs-card-guide [data-guide-action=reset]{margin-right:auto;padding:4px 0;font-size:var(--small)}
.sgs-card-guide [data-guide-action=cancel]{color:var(--sgs-text)}
.sgs-card-guide [data-guide-action=apply]{background:var(--sgs-accent);color:var(--sgs-bg);padding:6px 20px;font-weight:600}
.sgs-card-guide [data-guide-action=apply]:enabled:hover{border-color:var(--sgs-accent);color:var(--sgs-accent)}
.rg-notice,.rg-error:not(:empty){padding:6px var(--pad);flex:none}
.rg-error:not(:empty){color:var(--sgs-danger);overflow-wrap:anywhere;max-height:20vh;overflow:auto}
@media(max-width:950px),(max-height:650px){
  .sgs-card-guide{--pad:12px;max-height:calc(100vh - 16px);width:min(950px,calc(100vw - 16px))}
  .sgs-card-guide header,.sgs-card-guide footer{padding-block:7px}
  .rg-body{gap:16px;grid-template-columns:minmax(0,1fr) 248px}
  .rg-controls{padding-left:16px;justify-content:flex-start}
  .rg-step{padding:12px 0}.rg-step:first-child{padding-top:0}.rg-step:last-child{padding-bottom:0}
  .rg-caption,.rg-toolbar{margin-bottom:7px}.rg-samples{margin-top:7px}
}
@media(max-width:850px){
  .rg-samples{grid-template-columns:1fr;gap:0}
  .rg-sample span{width:6em}
}
@media(min-width:701px) and (max-height:560px){
  .rg-body{align-items:start;grid-template-columns:minmax(0,1fr) 266px;padding-block:8px}
  .rg-preview,.rg-controls{max-height:calc(100vh - 140px);overflow:auto;overscroll-behavior:contain}
  .rg-preview{width:100%;max-width:max(360px,calc(200vh - 478px));justify-self:center}
  .sgs-card-guide-table.rg-near{padding-bottom:50%}
  .rg-samples{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:4px}
  .rg-sample span{width:auto}
  .rg-sample{gap:5px}
  .rg-sample{font-size:var(--small)}
  .rg-sample input{height:25px}
  .rg-step{padding:6px 0}.rg-step p{margin-top:3px}
  .rg-caption{margin-bottom:4px}.rg-summary,.rg-step p{line-height:1.45}
  .sgs-card-guide [data-guide-action=suggest]{margin:0;min-height:26px}
}
@media(max-width:700px){
  .rg-body{display:block}.rg-controls{margin-top:14px;border:0;padding:0}
  .rg-step{padding:10px 0}.rg-step p{margin-top:5px}
  .sgs-card-guide footer{gap:5px}.sgs-card-guide [data-guide-action=apply]{padding:6px 12px}
}
@media(max-width:360px){
  .sgs-card-guide{--pad:8px}.sgs-card-guide [data-guide-action=reset] svg{display:none}
  .sgs-card-guide .rg-toolbar .sgs-segments button{min-width:42px}
  .sgs-card-guide [data-guide-action=compare]{min-width:0;padding-inline:6px}
  .sgs-card-guide footer button,.sgs-card-guide [data-guide-action=apply]{padding-inline:6px}
}
`;
