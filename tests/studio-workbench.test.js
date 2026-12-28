import test from 'node:test';
import assert from 'node:assert/strict';
import {benchBounds,benchCatalog} from '../src/ui/studio/workbench-model.js';

const area={x:0,y:0,width:1440,height:860};
const panel=(x,y=50,width=316,height=660)=>({left:x,right:x+width,top:y,bottom:y+height,width,height});
const lib={
  plugins:[
    {id:'cards',name:'卡牌',categories:['game'],match:'卡牌 明牌 牌堆'},
    {id:'ledger',name:'账本',categories:['info'],match:'账本 资产 预警'},
    {id:'demo',name:'自定义',categories:['game','tools'],match:'自定义 牌堆'},
  ],
  parts:[
    {id:'part:cards.query',part:{id:'cards'},name:'组合查询',match:'卡牌 组合查询 查牌'},
    {id:'part:cards.labels',part:{id:'cards'},name:'来源标签',match:'卡牌 来源标签 顺手牵羊 技能 牌的来历'},
    {id:'part:cards.pile',part:{id:'cards'},name:'牌堆结构',match:'卡牌 牌堆结构'},
    {id:'part:ledger.alert',part:{id:'ledger'},name:'预警设置',match:'账本 预警设置 减少 余额'},
  ]
};
test('宽屏工作台在主窗空侧，窄屏独立，不写入原位置',()=>{
  const left=Object.freeze(panel(22)),right=Object.freeze(panel(1100));
  assert.deepEqual(benchBounds(area,left),{overlay:false,x:348,y:50,width:624,height:660,side:'right'});
  assert.deepEqual(benchBounds(area,right),{overlay:false,x:466,y:50,width:624,height:660,side:'left'});
  assert.equal(benchBounds(area,panel(560,22,410)).width,540);
  assert(benchBounds({...area,width:680},left).overlay);
  assert(benchBounds({...area,height:270},right).overlay);
});
test('键盘占位、偏移视口和面板在屏外时入口都在当前可视区',()=>{
  for(const width of [248,280,392,510,750,1180])for(const height of [236,341,451,811]){
    for(const left of [-840,12,190,620,1240,1860]){
      const visual={x:125.5,y:36,width,height};
      const w=benchBounds(visual,panel(left,-50));
      assert(w.width>0&&w.height>0);
      assert(w.x>=visual.x&&w.x+w.width<=visual.x+width);
      assert(w.y>=visual.y&&w.y+w.height<=visual.y+height);
    }
  }
});
test('组件按名称、用途和多个关键词匹配，回车优先精确组件',()=>{
  const query=q=>benchCatalog(lib,{query:q});
  assert.deepEqual(query('卡牌　顺手').map(row=>row.best.id),['part:cards.labels']);
  assert.equal(query('牌堆')[0].best.id,'part:cards.pile');
  assert.equal(query('查牌')[0].parts.length,1);
  assert.equal(query('预警')[0].best.id,'part:ledger.alert');
  assert.equal(query(' 账本 ')[0].best.id,'ledger');
  assert.deepEqual(query('绝无此组件'),[]);
  assert.equal(benchCatalog(lib,{category:'tools'})[0].plugin.id,'demo');
});
test('常用快照可只收藏组件，按保存的 ID 隔离，并且不改目录或收藏顺序',()=>{
  const starred=Object.freeze(['part:cards.labels','bad','ledger']);
  const before=JSON.stringify(lib);
  const rows=benchCatalog(lib,{category:'saved',starred});
  assert.deepEqual(rows.map(r=>r.plugin.id),['cards','ledger']);
  assert.equal(rows[0].best.id,'part:cards.labels');
  assert.equal(rows[0].parts.length,1);
  assert.equal(rows[0].all.length,3);
  assert.equal(rows[1].parts.length,0);
  assert.equal(rows[1].best.id,'ledger');
  assert.equal(JSON.stringify(lib),before);
});
