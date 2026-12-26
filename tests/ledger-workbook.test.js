import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { JSDOM } from 'jsdom';
import { createWorkbook } from '../src/shared/records/workbook.js';

async function unpack(sheets) {
  const file = await createWorkbook(sheets);
  assert.equal(file.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return unzipSync(new Uint8Array(await file.arrayBuffer()));
}

test('Excel 导出可解析多个工作表，冻结首行并覆盖整份筛选范围', async () => {
  const columns = [
    { label: '对局编号', width: 26 }, { label: '出场武将' }, { label: '时间', format: 'datetime' },
    { label: '胜率', format: 'percent' }, { label: '收支', format: 'integer' }, { label: '余额' }, { label: '备注' },
  ];
  const local = new Date(2026, 0, 12, 3, 4, 5).getTime();
  const files = await unpack([
    { name: '战绩 & 出框', columns, rows: [
      ['00123456789012345678', ' 孙权 & <刘备> "张飞" ', local, 0.625, -1200, null, '=1+1'],
      ['@玩家', '+武将', null, 0, 0, 12.5, '-2+3\u0000'],
    ] },
    { name: '账本', columns: [{ label: '物品' }], rows: [] },
  ]);
  const docs = Object.fromEntries(Object.entries(files).map(([path, bytes]) =>
    [path, new JSDOM(strFromU8(bytes), { contentType: 'text/xml' }).window.document]));
  assert.equal(docs['_rels/.rels'].querySelector('Relationship').getAttribute('Target'), 'xl/workbook.xml');
  const sheets = [...docs['xl/workbook.xml'].querySelectorAll('sheet')];
  assert.deepEqual(sheets.map(el => el.getAttribute('name')), ['战绩 & 出框', '账本']);
  for (const sheet of sheets) {
    const id = sheet.getAttribute('r:id');
    const part = docs['xl/_rels/workbook.xml.rels'].querySelector('[Id="' + id + '"]').getAttribute('Target');
    assert.ok(docs['xl/' + part]);
    assert.ok(docs['[Content_Types].xml'].querySelector('[PartName="/xl/' + part + '"]'));
  }
  const doc = docs['xl/worksheets/sheet1.xml'];
  assert.equal(doc.querySelector('pane[state="frozen"]').getAttribute('topLeftCell'), 'A2');
  assert.equal(doc.querySelector('autoFilter').getAttribute('ref'), 'A1:G3');
  assert.equal(docs['xl/worksheets/sheet2.xml'].querySelector('autoFilter').getAttribute('ref'), 'A1:A1');
  assert.equal(doc.querySelector('col').getAttribute('width'), '26');
  const cell = ref => doc.querySelector('c[r="' + ref + '"]');
  assert.equal(cell('A2').textContent, '00123456789012345678');
  assert.equal(cell('B2').textContent, ' 孙权 & <刘备> "张飞" ');
  for (const address of ['A2', 'B2', 'G2', 'A3', 'B3', 'G3']) assert.equal(cell(address).getAttribute('t'), 'inlineStr');
  assert.equal(cell('G2').textContent, '=1+1');
  assert.equal(cell('G3').textContent, '-2+3\ufffd');
  assert.equal(doc.querySelector('f'), null);
  const formats = docs['xl/styles.xml'].querySelectorAll('cellXfs > xf');
  const format = ref => formats[Number(cell(ref).getAttribute('s'))].getAttribute('numFmtId');
  assert.equal(format('C2'), '164');
  assert.equal(format('D2'), '165');
  assert.equal(format('E2'), '3');
  assert.equal(Math.round((Number(cell('C2').textContent) - 25569) * 86400000), Date.UTC(2026, 0, 12, 3, 4, 5));
  assert.equal(cell('D2').textContent, '0.625');
  assert.equal(cell('E2').textContent, '-1200');
  assert.equal(cell('F2'), null);
  assert.equal(cell('E3').textContent, '0');
  assert.equal(cell('F3').textContent, '12.5');
});

test('Excel 导出在没有原生压缩的浏览器保留跨块记录和双字母列', async () => {
  const compression = globalThis.CompressionStream;
  const rows = Array.from({ length: 350 }, (_, i) => Array(28).fill('第 ' + (i + 1) + ' 行'));
  try {
    globalThis.CompressionStream = undefined;
    const files = await unpack([{ name: '流水', columns: Array(28).fill({ label: '列' }), rows }]);
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
    assert.equal(sheet.match(/<row /g).length, 351);
    assert.match(sheet, /<c r="AB351"[^>]*><is><t[^>]*>第 350 行<\/t>/);
    assert.match(sheet, /<autoFilter ref="A1:AB351"/);
  } finally {
    globalThis.CompressionStream = compression;
  }
});

test('超过 Excel 容量或输入异常明确报错，避免截断或生成损坏文件', async () => {
  const sheet = { name: '流水', columns: [{ label: '数量' }], rows: [] };
  await assert.rejects(createWorkbook([sheet, sheet]), /重复/);
  await assert.rejects(createWorkbook([{ ...sheet, name: '无效\/表名' }]), /名称无效/);
  await assert.rejects(createWorkbook([{ ...sheet, rows: Array(1048576) }]), /1048575/);
  await assert.rejects(createWorkbook([{ ...sheet, rows: [['物'.repeat(32768)]] }]), /32767/);
  await assert.rejects(createWorkbook([{ ...sheet, rows: [[NaN]] }]), /数值无效/);
  await assert.rejects(createWorkbook([{ ...sheet, rows: [[1, 2]] }]), /列不匹配/);
});
