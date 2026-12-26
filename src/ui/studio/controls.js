export const shapes = {
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
  layers:'M12 2.5 22 8 12 13.4 2 8Z M2 12.4l10 5.4 10-5.4 M2 16.8l10 5.3 10-5.3',
  wallet:'M19 7V4L6 5a3 3 0 0 0-3 3v10a2 2 0 0 0 2 2h15V8H5m15 4h-4a2 2 0 0 0 0 4h4m-4-2h.2',
  record:'M3 20h18M5 16V9h3v7m3 0V4h3v12m3 0v-5h3v5',
  grip:'M7 6h.5M16 6h.5M7 12h.5M16 12h.5M7 18h.5M16 18h.5',
  up:'M5 13l7-7 7 7M12 6v13',
  down:'M5 11l7 7 7-7M12 5v13',
  eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeOff:'M3 3l18 18M9 5.5A10 10 0 0 1 12 5c6.5 0 10 7 10 7a20 20 0 0 1-3 4M6 7a20 20 0 0 0-4 5s3.5 7 10 7a12 12 0 0 0 5-1.1M9.5 10a3 3 0 0 0 4.5 4.5',
  windows:'M3 15V5a2 2 0 012-2h10a2 2 0 012 2v2M9 9h11a1 1 0 011 1v10a1 1 0 01-1 1H9a1 1 0 01-1-1V10a1 1 0 011-1z',
  pop:'M13 4h7v7M20 4l-9 9M10 5H5a1 1 0 00-1 1v13a1 1 0 001 1h13a1 1 0 001-1v-5',
  layout:'M3 4h18v16H3zM10 4v16M10 12h11',
  landscape:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 17l5-5 3 3 5-6 5 6M8 8h.01',
  home:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  star:'M12 3l2.85 5.78 6.38.92-4.61 4.5 1.09 6.35L12 17.55l-5.71 3 1.09-6.35-4.61-4.5 6.38-.92Z',
  ledger:'M6 3h13v18H6a2 2 0 01-2-2V5a2 2 0 012-2zM4 17h15M9 7l2.5 3L14 7m-5 4h5m-2.5-1v4',
  access:'M12 2l8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5zM9 12l2 2 4-5',
  pin:'M14 3l7 7-2 1-1-1-4 5v4l-9-9h4l5-4-1-1zM4 20l5-5',
  lock:'M6 10h12v10H6zM8 10V7a4 4 0 018 0v3M12 14v2',
  unlock:'M6 10h12v10H6zM8 10V7a4 4 0 018 0M12 14v2',
  focus:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M8 12a4 4 0 108 0 4 4 0 10-8 0',
  compact:'M3 9h18M3 15h18M9 3l3 3 3-3M9 21l3-3 3 3',
  full:'M3 9h18M3 15h18M9 5l3-3 3 3M9 19l3 3 3-3',
  resize:'M4 20L20 4M12 20l8-8',
  redo:'M16 4l5 5-5 5m5-5H9a6 6 0 000 12',
  plus:'M12 5v14M5 12h14',
  next:'M9 5l7 7-7 7',
  back:'M15 5l-7 7 7 7',
  edit:'M4 16L16 4l4 4L8 20H4zM13 7l4 4',
  dock:'M4 4h16v16H4zM15 4v16M7 12h5M9 9l3 3-3 3',
  left:'M3 4h18v16H3zM6 7h4v4H6zM6 14h4v3H6z',
  right:'M3 4h18v16H3zM14 7h4v4h-4zM14 14h4v3h-4z',
  split:'M3 4h18v16H3zM6 7h4v4H6zM14 14h4v3h-4z',
  income:'M5 5l14 14M8 19h11V8',
  expense:'M5 19L19 5M8 5h11v11',
  more:'M5 12a.8.8 0 110 .01M12 12a.8.8 0 110 .01M19 12a.8.8 0 110 .01'
};
export const symbol = name=>Object.prototype.hasOwnProperty.call(shapes,name)?{paths:[shapes[name]]}:name;
export function label(node,text) {
  if(node.title!==text)node.title=text;
  attr(node,'aria-label',text);
  return node;
}
export function text(node,value) {
  if (node.textContent!==value) node.textContent=value;
}
export function attr(node,key,value){
  if(node.getAttribute(key)!==String(value))node.setAttribute(key,String(value));
}
export const pressed=(node,value)=>attr(node,'aria-pressed',!!value);
export function hidden(node,value){
  if(node.hidden!==!!value)node.hidden=!!value;
}
export function controls(doc,{deskElements,createIcon}) {
  const ui=deskElements(doc);
  const glyph=name=>createIcon(doc,symbol(name));
  const icon=(title,name,action)=>ui.icon(title,symbol(name),action);
  function action(title,name,fn,cls='') {
    const node=ui.button('',fn,'st-action '+cls);
    node.append(glyph(name),ui.el('span','',title));
    return node;
  }
  return {...ui,glyph,icon,action};
}
export function arrows(e,step=10) {
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if (!delta||e.altKey||e.ctrlKey||e.metaKey) return;
  e.preventDefault();
  return delta.map(n=>n*(e.shiftKey?1:step));
}
