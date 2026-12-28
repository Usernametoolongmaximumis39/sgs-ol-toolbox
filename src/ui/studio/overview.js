import {KEYS} from './layouts.js';
import {boardSettings} from './overview-model.js';
import {overviewPage} from './overview-page.js';

// Only one local overview, independent of the game's HUD and the individual
// windows. The document reference matters: a browser can reuse the WindowProxy
// after navigation, when it is no longer our document to write or close.
export function createOverview(ctx,changed){
  const {win,scope,info,shell,settings}=ctx;
  let live,opening,timer;
  const canTop=typeof win.documentPictureInPicture?.requestWindow==='function';
  function current(entry){
    return !!entry&&!scope.closed&&!!entry.owner&&info.owner()===entry.owner&&info.layouts.status().account===entry.owner;
  }
  function owns(entry){
    try{return !!entry?.target&&!entry.target.closed&&entry.target.document===entry.doc;}
    catch{return false;}
  }
  function clear(entry){
    if(!owns(entry))return;
    const {target}=entry;
    try{entry.page?.dispose();}catch{}
    try{
      if(owns(entry)){
        entry.doc.body.textContent='此总览已关闭。';
        entry.doc.title='副屏总览';
        target.close();
      }
    }catch{}
  }
  function notify(){if(!scope.closed)changed(null,'overview');}
  function close(){
    const old=live;
    live=opening=null;
    if(timer!=null)win.clearInterval(timer);
    timer=null;
    clear(old);
    if(old)notify();
  }
  function check(){
    if(opening&&!current(opening))opening=null;
    if(live&&(!current(live)||!owns(live)))close();
  }
  function refresh(key,reason){
    if(reason==='account'){close();return;}
    check();
    if(!live||key&&!KEYS.includes(key))return;
    try{live.page.render(key,reason);}
    catch{close();shell.notify('总览已停止刷新，请重新打开。');}
  }
  async function open(kind='window'){
    if(opening||scope.closed||info.layouts.sync()||!['window','top'].includes(kind))return false;
    const top=kind==='top';
    if(!info.owner()){shell.notify('登录后可打开副屏总览。');return false;}
    if(!KEYS.some(info.has)){shell.notify('请先在管理中启用信息窗对应的插件。');return false;}
    if(top&&!canTop){shell.notify('当前浏览器不支持置顶。');return false;}
    check();
    if(live?.kind===kind){
      try{live.target.focus();return true;}
      catch{close();}
    }
    const prior=live;
    const entry={owner:info.owner(),kind};
    opening=entry;
    try{
      const width=top?480:980,height=top?570:660;
      const target=top?await win.documentPictureInPicture.requestWindow({width,height}):
        win.open('','_blank','popup,width='+width+',height='+height+',resizable=yes,scrollbars=yes');
      if(!target||target===win||!top&&target.location.href!=='about:blank')throw Error('未打开');
      if(!top)target.opener=null;
      entry.target=target;entry.doc=target.document;
      if(opening!==entry||!current(entry)){clear(entry);return false;}
      const active=()=>live===entry&&owns(entry)&&current(entry);
      const prefs=boardSettings(settings,entry.owner);
      entry.page=overviewPage(ctx,target,prefs,active);
      entry.page.render(null,'open');
      target.addEventListener('pagehide',()=>{if(live===entry)close();},{once:true});
      live=entry;
      clear(prior);
      if(timer==null)timer=win.setInterval(check,1500);
      notify();
      return true;
    }catch{
      if(live===entry)live=null;
      clear(entry);
      if(opening===entry&&!scope.closed)shell.notify(top?'未能打开置顶总览，可使用普通窗口。':'未能打开总览，请检查浏览器弹窗权限。');
      return false;
    }finally{
      if(opening===entry)opening=null;
    }
  }
  scope.add(info.subscribe(refresh));
  scope.listen(win,'pagehide',close);
  scope.add(close);
  return {open,close,canTop,get kind(){return live?.kind;},restyle:()=>refresh(null,'style')};
}
