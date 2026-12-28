const labels={played:'场次',rate:'胜率',wins:'胜',losses:'负',draws:'平',unknown:'未知'};
export const resultFields=Object.keys(labels).map(key=>'results:'+key);
export const resultNames=Object.fromEntries(Object.entries(labels).map(([key,name])=>['results:'+key,name]));
export const resultNotes={
  unknown:'暂时无法确认当前账号。',
  unavailable:'请安装、启用或更新出框与胜率统计。',
  loading:'正在读取本机战绩…',
  error:'读取战绩失败，暂时无法确认。',
  incomplete:'今日记录有缺口，暂时无法确认战绩。',
  empty:'还没有今天开局并结算的排位、斗地主或单骑记录。可打开对局记录刷新。'
};
export function rateText(rate){
  if(rate==null||!Number.isFinite(rate))return '—';
  return (rate*100).toFixed(1).replace(/\.0$/,'')+'%';
}
export function resultMetric(id,data){
  const key=id.slice(8),name=labels[key];
  if(data.status!=='ok')return {id,name,value:'—',hint:resultNotes[data.status]||'暂无战绩',warning:false};
  const value=key==='rate'?rateText(data.rate):String(data[key]);
  const suffix=data.partial?'，记录有缺口':'';
  const hint=key==='rate'?value==='—'?'今日没有分出胜负的记录':data.wins+' 胜 '+data.losses+' 负，平局和未知不计入胜率':'今日记录 · '+name+' '+value;
  return {id,name,value,hint:hint+suffix,warning:!!data.partial};
}
export function resultSummary(initial,data){
  if(data.status!=='ok')return {...initial,note:resultNotes[data.status]||'暂无战绩'};
  return {...initial,label:'已记录 '+data.played+' 场',cells:resultFields.map(id=>resultMetric(id,data)),
    last:data.last||[],note:(data.partial?'记录有缺口。':'')+(data.officialOnly?'含官方战绩 '+data.officialOnly+' 局。':'')+'按开局日统计，胜率只计胜负。'};
}
