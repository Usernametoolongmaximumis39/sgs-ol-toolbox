import test from 'node:test';
import assert from 'node:assert/strict';
import {glanceValue,shortFigure} from '../src/ui/studio/glance.js';
import {reading} from '../src/ui/studio/summary.js';
import {previewFigures} from '../src/ui/studio/metric-preview.js';

const present=(key,data={})=>{
  const item={favorites:[],group:'name'},raw={status:'ok',...data};
  return {...raw,...reading(key,raw,item),group:item.group};
};
test('首页数字遵循原数据未确认、空记录、零值和仅有上限的区别',()=>{
  for(const status of ['unknown','loading','unavailable','error','incomplete','disabled','empty']){
    for(const key of ['deck','ledger','assets','results']){
      const view=present(key,{status});
      assert.equal(glanceValue(key,view).value,'');
      assert.deepEqual(previewFigures(key,view),[]);
    }
  }
  const deck=present('deck',{complete:false,unseen:108,total:160,rows:[{unseen:8,total:10,label:'桃'}]});
  const a=glanceValue('deck',deck);
  assert.equal(a.value,'≤108');assert.match(a.caption,/上限/);
  assert.equal(previewFigures('deck',deck)[0].value,'≤8');
  const ledger=present('ledger',{count:1,expense:0,income:66});
  const b=glanceValue('ledger',ledger);
  assert.equal(b.value,'0');assert.match(b.detail,/收入 66/);
  assert.equal(glanceValue('ledger',{...ledger,partial:true}).caption,'记录有缺口');
  const game=present('results',{played:3,wins:0,losses:0,draws:1,unknown:2,rate:null});
  assert.equal(glanceValue('results',game).value,'—');
  assert.equal(glanceValue('results',game).caption,'未分胜负');
});
test('首页余额只用可确定的元宝，不能换成数量已知的其他物品',()=>{
  const known={id:100016,name:'元宝',count:0},other={id:79000001,name:'祈福灯',count:28};
  const glance=items=>glanceValue('assets',present('assets',{items}));
  assert.equal(glance([other]).value,'—');
  assert.equal(glance([other,{...known,count:null}]).value,'—');
  assert.equal(glance([known,{...known,id:77}]).value,'—');
  assert.equal(glance([other,known]).value,'0');
  const large=glance([other,{...known,count:102399992}]);
  assert.equal(large.value,'1亿+');assert.match(large.detail,/102399992/);
  assert.deepEqual(['0','—','999999','3250000','3250001','89999999','10500000000000','9007199254740991'].map(shortFigure),
    ['0','—','999999','325万','325万+','8999万+','10万亿+','9007万亿+']);
});
test('拖出数字沿用原字段，重名资产仍能辨认，优先展示关注的物品',()=>{
  const view=present('assets',{items:[{name:'祈福灯',id:79000001,count:99},{name:'祈福灯',id:79000002,count:0}]});
  view.cells[1].marked=true;
  const digits=previewFigures('assets',view);
  assert.deepEqual(digits.map(c=>c.id),['assets:79000002:祈福灯','assets:79000001:祈福灯']);
  assert.notEqual(digits[0].name,digits[1].name);
  assert.deepEqual(digits.map(c=>c.value),['0','99']);
  assert.deepEqual(previewFigures('ledger',present('ledger',{count:1,expense:0,income:66})).map(c=>c.id),['ledger:expense','ledger:income']);
});
