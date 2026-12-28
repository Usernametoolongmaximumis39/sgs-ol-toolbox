import { compareVersions } from '../market/updates.js'

// Shared by the website and the microclient's local start page. All user content
// is rendered as text. Only the caller knows how to read the installation and send requests.
export function mountFeedbackCenter(container, options) {
  const { getSnapshot, request, desktop = false } = options
  container.innerHTML = `<style>form,fieldset{display:grid;min-width:0;margin:0;padding:0;border:none;gap:18px}
section,aside,fieldset>*{min-width:0}section>div+form{margin-top:22px}
h1{margin:0}h2{font-size:17px}aside h2{font-size:18px}
#gate{padding-bottom:15px;border-bottom:1px solid var(--line)}
#gate p,#warning,#status{margin-top:5px}#gate:has(+form[hidden]){border:none;padding-bottom:0}
#choices{display:flex;gap:4px;flex-wrap:wrap;background:#12191c;border-radius:10px;padding:4px;margin-top:9px}
#choices button{flex:1;padding:8px 6px;white-space:nowrap;border-color:transparent;font-size:14px;color:#bfc7c9;background:none}
#choices button[aria-pressed=true]{background:#3b352a;border-color:#967b49;color:var(--gold)}
textarea,input{width:100%;min-width:0;color:inherit;background:#101619;font:inherit;padding:11px 13px;border:1px solid #ffffff30;border-radius:9px}
textarea{display:block;margin-top:9px;resize:vertical;min-height:114px}textarea::placeholder,input::placeholder{color:#93a0a6}
button{font-size:14px;padding:8px 14px}button:disabled{opacity:.5;cursor:default}
#plugins{max-height:200px;overflow:auto;overscroll-behavior:contain;margin-top:6px}
#plugins button{background:transparent;color:#e0e6e6;width:100%;padding:9px 10px;justify-content:space-between;border:0;border-radius:0;border-left:2px solid transparent;font-weight:400;text-align:left;overflow-wrap:anywhere}
#plugins button:focus-visible{outline-offset:-3px}#plugins button:hover{background:#ffffff0a}
#plugins button[aria-pressed=true]{border-left-color:var(--gold);background:linear-gradient(90deg,#dfb86920,transparent);color:var(--gold)}
#plugins small{font-size:12px;flex-shrink:0}#plugins span{min-width:0}#filter{padding:7px 12px;margin-top:8px;font-size:14px}
#files div{display:flex;gap:10px;justify-content:space-between;align-items:center;font-size:13px;overflow-wrap:anywhere}
#files button{white-space:nowrap;border:0;background:none}#files{max-height:170px;overflow:auto}
#add{border-style:dashed;background:transparent}#total{font-variant-numeric:tabular-nums}
#send{width:100%;padding:12px}#privacy,details,aside p{font-size:13px;color:var(--dim)}summary{cursor:pointer;color:var(--gold)}
#ticket{font-size:17px;letter-spacing:.04em;text-align:center;margin:14px 0;color:var(--gold);font-family:monospace}
#result p,#progress p{margin:10px 0}#result h2{font-size:23px}#status:empty{display:none}
[data-review] #materials,[data-review] #versions{display:none}
aside .line{padding:11px 0;font-size:14px}aside p{margin-bottom:0}#review{font-size:14px}
@media(max-width:570px){#choices button{flex:1 0 28%}#plugins button{flex-wrap:wrap;gap:2px 8px}#ticket{font-size:14px;letter-spacing:0;padding-inline:4px}}
</style>
<div class="grid"><section>
<div id="gate" aria-live="polite"><div class="row"><h2 id="head">正在检测工具箱…</h2><button id="retry" hidden>重新检测</button></div>
<p id="reason">正在读取当前安装信息。</p><span id="update" hidden></span></div>
<form hidden><fieldset>
<div><h2>反馈类型</h2><div id="choices" role="group" aria-label="反馈类型">
<button type="button" data-type="bug">Bug / 故障</button>
<button type="button" data-type="feature">功能需求</button>
<button type="button" data-type="ui">UI 体验</button>
<button type="button" data-type="question">内容咨询</button>
<button type="button" data-type="other">其他</button></div></div>
<div id="affected" hidden><div class="row"><h2>涉及的插件</h2><small id="count">至少选择一个</small></div>
<input type="search" id="filter" placeholder="搜索已安装插件" aria-label="搜索已安装插件">
<div id="plugins"></div><p id="warning" role="status"></p></div>
<div><h2><label for="message">详细描述</label></h2>
<textarea id="message" rows="4" placeholder="请先选择反馈类型"></textarea></div>
<div><div class="row"><button type="button" id="add"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>添加附件</button><small id="total"></small></div>
<input hidden type="file" id="attach" multiple accept=".png,.jpg,.jpeg,.webp,.sip,.sgs,.mp4,.mov,.webm,.zip"><div id="files"></div>
<p id="fileError" class="bad" role="status"></p></div>
<p id="privacy">提交即同意智谱 GLM 初审正文、图片、录屏抽帧、游戏录像格式和版本，以及 ZIP 内的同类材料和文字。原件供管理员查看。服务器记录 IP、版本和所选插件。请先遮挡隐私，勿上传密码或登录凭据。</p>
<button class="primary" id="send" disabled>提交初审</button></fieldset></form>
<div id="progress" hidden><h2>正在等待 GLM 初审</h2><p id="review"></p><button id="poll">查询进度</button></div>
<div id="result" hidden><h2 class="ok" tabindex="-1">初审通过</h2>${desktop ?
    '<p>工单已自动添加到微端。请勿分享编号。</p><p id="ticket" aria-label="工单编号"></p><button id="again" class="primary">再提一条</button>' :
    '<p>请保存工单编号。编号只能绑定一次，不要分享给他人。</p><input id="ticket" readonly aria-label="工单编号"><div class="row"><button id="copy" class="primary">复制工单编号</button><button id="again">再提一条</button></div><p>回到游戏，打开「反馈」，粘贴编号后点「绑定工单」。</p>'}</div>
<p id="status" role="status"></p>
</section><aside><div id="versions"><h2>版本检测</h2>
<div class="line">当前版本<strong id="local">等待检测</strong></div><div class="line">最新版本<strong id="latest">等待检测</strong></div>
<p id="inventory"></p>
<hr></div><div id="materials"><h2>提交材料</h2><p>正文和附件合计最多 10 MB。支持截图、游戏录像、录屏和 ZIP，请在描述中注明出错的时间点。</p>
<details><summary>查看支持的格式</summary><p>最多 32 个文件。图片支持 JPG、PNG 和静态 WebP，单张最多 1600 万像素，合计 8000 万像素。录像支持 SIP、SGS、MP4、MOV 和 WebM。</p><p>ZIP 可含上述材料及 UTF-8 的 TXT、LOG、JSON、CSV 和 MD。请勿加密或嵌套。展开后合计不超过 20 MB、32 份文件，文本合计最多 6 万字。超长正文取首尾共 6 万字初审，管理员可查看全文。</p></details>
<hr></div><h2>怎样收到回复？</h2><p>${desktop?'初审通过后，微端自动绑定提交时的游戏账号。提交时未登录，则绑定下一次在主窗口登录的账号。':'初审通过后，在游戏内绑定工单。'}有新回复时，${desktop?'微端底部的「工具箱反馈」':'工具箱的「反馈」'}入口会提醒你。请在收到提醒的这次登录中查看。</p></aside></div>`
  const $=id=>container.querySelector('#'+id)
  const form=container.querySelector('form'), fields=container.querySelector('fieldset')
  if(!desktop)$('update').innerHTML='<a href="index.html">前往更新 →</a>'
  const valid=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/, limit=10*1024*1024
  const entries=[...container.querySelectorAll('[data-type]')]
  const prompts={bug:'在哪个场景、做了什么操作？预期和实际结果分别是什么？',feature:'希望新增什么功能？你会在什么情况下用到它？',ui:'哪个界面不方便使用？请描述设备、字号或分辨率。',question:'想了解工具箱的哪项功能或内容？',other:'请具体描述想反馈的内容。'}
  let version='', plugins=[], versions=null, category='', checked=false, files=[], receipt='', timer, generation=0
  const selected=new Set()
  const encoder=new TextEncoder()
  const read=key=>{try{return sessionStorage.getItem('sgs-feedback-'+key)}catch{return null}}
  function save(key,value){
    try{value?sessionStorage.setItem('sgs-feedback-'+key,value):sessionStorage.removeItem('sgs-feedback-'+key)}catch{}
  }
  function status(text,error=true){
    $('status').className=error?'bad':'ok'
    $('status').textContent=text
  }
  function used(){return encoder.encode($('message').value).length+files.reduce((n,f)=>n+f.size,0)}
  function controls(){
    const size=used()
    $('total').textContent=(size<1024?size+' B':size<1048576?Math.ceil(size/1024)+' KB':(size/1048576).toFixed(2)+' MB')+' / 10 MB'+(size>limit?' · 超出限制':'')
    $('total').className=size>limit?'bad':''
    $('send').disabled=!checked||!category||category==='bug'&&(!selected.size||!versions)||size>limit||(!files.length&&!$('message').value.trim())
  }
  function resetAttempt(){
    receipt=''
    status('')
    controls()
  }
  function drawPlugins(){
    const list=$('plugins'), search=$('filter').value.trim().toLowerCase()
    list.replaceChildren()
    $('count').textContent=selected.size?'已选 '+selected.size+' 个':'至少选择一个'
    $('filter').hidden=!plugins.length
    const outdated=plugins.some(([id,,v])=>selected.has(id)&&versions?.[id]&&versions[id]!==v)
    $('warning').textContent=!plugins.length?(desktop?'未读取到插件，请在插件市场确认安装情况后重新检测。':'未读取到已安装插件。请在游戏中打开「反馈」，点击「打开反馈网页」。'):
      !versions?'无法核对市场版本，请重新检测。':outdated?'所选插件与市场版本不同，建议更新后再确认问题。':''
    for(const [id,name,v] of plugins){
      if(!(name+' '+id).toLowerCase().includes(search))continue
      const button=document.createElement('button'), label=document.createElement('span'), info=document.createElement('small')
      const latest=versions?.[id]
      button.type='button'
      button.setAttribute('aria-pressed',String(selected.has(id)))
      label.textContent=(selected.has(id)?'已选 · ':'')+name
      info.textContent='v'+v+(!latest?' · 未收录':v===latest?' · 最新':' · 市场 v'+latest)
      info.className=!latest?'':v===latest?'ok':'kicker'
      button.title=id
      button.append(label,info)
      button.onclick=()=>{
        selected.has(id)?selected.delete(id):selected.add(id)
        const scroll=list.scrollTop, index=[...list.children].indexOf(button)
        drawPlugins()
        list.scrollTop=scroll
        list.children[index]?.focus({preventScroll:true})
        resetAttempt()
      }
      list.append(button)
    }
    if(plugins.length&&!list.children.length)list.textContent='没有匹配的已安装插件'
  }
  function drawFiles(){
    $('files').replaceChildren()
    files.forEach((file,i)=>{
      const line=document.createElement('div'), remove=document.createElement('button')
      remove.type='button'
      remove.textContent='移除'
      remove.setAttribute('aria-label','移除 '+file.name)
      remove.onclick=()=>{files.splice(i,1);$('fileError').textContent='';drawFiles();resetAttempt()}
      line.append(file.name+' · '+Math.ceil(file.size/1024)+' KB',remove)
      $('files').append(line)
    })
  }
  $('attach').onchange=()=>{
    const batch=Array.from($('attach').files)
    $('attach').value=''
    const error=batch.some(f=>!f.size||!/\.(jpe?g|png|webp|sip|sgs|mp4|mov|webm|zip)$/i.test(f.name))?'文件为空或格式不支持':
      used()+batch.reduce((n,f)=>n+f.size,0)>limit?'正文和附件合计超过 10 MB':files.length+batch.length>32?'最多添加 32 个文件':''
    $('fileError').textContent=error?'本次未添加，'+error+'。':''
    if(!error){files.push(...batch);drawFiles();resetAttempt()}
  }
  $('add').onclick=()=>$('attach').click()
  $('filter').oninput=drawPlugins
  $('message').oninput=resetAttempt
  for(const button of entries){
    button.setAttribute('aria-pressed','false')
    button.onclick=()=>{
      category=button.dataset.type
      for(const node of entries)node.setAttribute('aria-pressed',String(button===node))
      $('affected').hidden=category!=='bug'
      $('message').placeholder=prompts[category]
      drawPlugins()
      resetAttempt()
    }
  }
  function gate(head,reason,ok=false){
    delete container.dataset.review
    checked=ok
    $('message').readOnly=false
    $('head').textContent=head
    $('head').className=ok?'ok':''
    $('reason').textContent=reason
    $('retry').hidden=!desktop&&ok&&!!versions
    form.hidden=!ok
    controls()
  }
  async function check(){
    const epoch=++generation
    gate('正在核对版本…','')
    $('retry').hidden=true
    let snapshot
    try { snapshot=await getSnapshot() }
    catch {
      if(epoch===generation)gate('无法读取工具箱信息','请稍后重新检测。')
      return
    }
    if(epoch!==generation)return
    version=snapshot?.version
    $('update').hidden=true
    $('latest').textContent='等待检测'
    if(typeof version!=='string'||!/^\d{1,6}\.\d{1,6}\.\d{1,6}-(dev|(?:beta-)?(?:full|lite|max))$/.test(version)){
      $('local').textContent='未检测到'
      return gate('未检测到工具箱',desktop?'请确认微端核心已正常安装。':'请启用最新版浏览器脚本并允许访问本站。若游戏内尚无「打开反馈网页」按钮，请先使用游戏内原有反馈入口。')
    }
    const v=version.split('-')[0], beta=version.includes('-beta-')
    $('local').textContent=(beta?'公测版 ':version.endsWith('-dev')?'开发版 ':'稳定版 ')+'v'+v
    plugins=Array.isArray(snapshot?.plugins)?snapshot.plugins.filter(p=>Array.isArray(p)&&p.length===3&&p.every(x=>typeof x==='string')&&/^[a-z][a-z0-9.-]{0,63}$/.test(p[0])&&valid.test(p[2])):[]
    $('inventory').textContent=plugins.length?'已读取 '+plugins.length+' 个插件，仅提交所选项。':desktop?'本机插件库暂无可用记录。':'从游戏内打开本页，才能读取插件列表。'
    for(const id of selected)if(!plugins.some(p=>p[0]===id))selected.delete(id)
    try{
      const result=await request(beta?'?beta':'')
      if(epoch!==generation)return
      if(!valid.test(result.latest))throw Error()
      $('latest').textContent='v'+result.latest
      if(v!==result.latest){
        if(compareVersions(v,result.latest)>0){
          return gate('当前版本尚未开放反馈','本机版本高于反馈服务支持的版本。请等该版本开放后重新检测，无需降级。')
        }
        $('update').hidden=desktop||beta
        return gate('请先更新工具箱',desktop?'请在微端更新核心，重启微端后再提交。':'请更新至当前渠道最新版，重启游戏，再从游戏内重新打开反馈页。')
      }
      versions=result.plugins
      drawPlugins()
      gate('版本检测通过',beta?'一般反馈不计入公测续期，请在游戏内单独提交续期建议。':'',true)
    }catch{if(epoch===generation)gate('无法核对版本','请检查网络后重新检测。')}
  }
  $('retry').onclick=check
  function encode(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onerror=reader.onabort=reject
      reader.onload=()=>resolve({name:file.name,data:reader.result.split(',')[1]})
      reader.readAsDataURL(file)
    })
  }
  function waiting(){
    container.dataset.review='pending'
    ++generation
    $('gate').hidden=form.hidden=true
    $('progress').hidden=false
    $('review').textContent=desktop?'审核期间可返回游戏，稍后再到起始页查看。':'本页会自动查询进度。请保留此标签页。'
  }
  function finish(data){
    clearTimeout(timer)
    if(data.state==='pending'){
      waiting()
      timer=setTimeout(poll,4000)
      return
    }
    if(data.state==='approved'&&/^[A-F0-9]{24}$/.test(data.ticket)){
      $('progress').hidden=form.hidden=$('gate').hidden=true
      container.dataset.review='approved'
      $('ticket')[desktop?'textContent':'value']=data.ticket.match(/.{6}/g).join('-')
      $('result').hidden=false
      if(container.getClientRects().length)$(desktop?'again':'copy').focus()
      status('')
      return
    }
    const reasons={unrelated:'请提交与工具箱相关的内容。',vague:'请补充具体场景、复现步骤或要咨询的问题。',duplicate:'请补充新的信息。',unreadable:'附件无法读取，请检查格式、大小和压缩包内容。',unavailable:'初审服务暂时不可用，请稍后重新提交。'}
    if(!Object.prototype.hasOwnProperty.call(reasons,data.state))throw Error()
    save('receipt','')
    receipt=''
    $('progress').hidden=true
    $('gate').hidden=false
    fields.disabled=false
    status('未生成工单。'+reasons[data.state])
    check()
  }
  async function poll(){
    clearTimeout(timer)
    $('poll').disabled=true
    try{finish(await request('/status',{receipt}))}
    catch(error){
      if(error.status===404){
        save('receipt','')
        $('progress').hidden=true
        $('gate').hidden=false
        fields.disabled=false
        status('未找到审核记录，请重新提交。')
        check()
      }else{
        $('review').textContent='暂时无法查询，稍后会自动重试。'
        timer=setTimeout(poll,15000)
      }
    }finally{$('poll').disabled=false}
  }
  $('poll').onclick=poll
  form.onsubmit=async event=>{
    event.preventDefault()
    if(!checked||fields.disabled||$('send').disabled)return
    fields.disabled=true
    status('正在上传，请稍候…',false)
    receipt ||= Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
    try{
      const body={receipt,version,category,consent:true,message:$('message').value,files:await Promise.all(files.map(encode)),
        plugins:category==='bug'?plugins.filter(([id])=>selected.has(id)).map(([id,,version])=>({id,version})):[]}
      save('receipt',receipt)
      const result=await request('',body)
      status('')
      finish(result)
    }catch(error){
      fields.disabled=false
      if(error.status)save('receipt','')
      const errors={400:'请检查反馈内容、文件名及实际格式。',412:'工具箱有新版，请先更新。',413:'正文和附件合计超过 10 MB。',429:'提交较频繁，请稍后再试。',503:'服务暂时不可用，请稍后重试。'}
      status(errors[error.status]||'无法确认送达，内容已保留。请重试。')
      if(error.status===412){
        gate('请先更新工具箱','提交期间发布了新版本，请先复制草稿，再更新并重启游戏。')
        form.hidden=false
        $('message').readOnly=true
        $('send').disabled=true
        $('retry').hidden=true
      }
    }
  }
  if(!desktop)$('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText($('ticket').value);status('工单编号已复制。',false)}
    catch{$('ticket').select();status('已选中编号，请手动复制。',false)}
  }
  $('again').onclick=()=>{
    save('receipt','')
    delete container.dataset.review
    options.restart()
  }
  receipt=read('receipt')||''
  if(receipt){waiting();poll()}
  else check()
  return () => {
    if(!fields.disabled&&!$('gate').hidden)check()
  }
}
