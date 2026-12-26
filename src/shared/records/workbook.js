// Standalone viewer: package the workbook locally, including on offline sync servers.
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relations = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const styles = xml + '<styleSheet xmlns="' + spreadsheet + '">' + [
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts>',
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFE2A5"/><name val="Calibri"/></font></fonts>',
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FF243346"/><bgColor indexed="64"/></patternFill></fill></fills>',
  '<borders count="1"><border/></borders>',
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
  '<cellXfs count="5"><xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0"/>',
  '<xf xfId="0" numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>',
  ...[164, 165, 3].map(id => '<xf xfId="0" numFmtId="' + id + '" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>'),
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
].join('');

function escapeText(value) {
  if (value.length > 32767) throw new Error('单个单元格超过 Excel 的 32767 字符限制');
  return value.replace(/_x[\da-f]{4}_/gi, token => '_x005F_' + token.slice(1))
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '\ufffd')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll('\r', '&#13;');
}

function columnName(index) {
  let name = '';
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}

function columnWidth({ label, width, format }) {
  if (Number.isFinite(width)) return Math.min(255, Math.max(1, width));
  const size = label.replace(/[^\x00-\x7f]/g, 'xx').length;
  return Math.min(60, Math.max(size + 5, format === 'datetime' ? 23 : 14));
}

function cell(address, value, format) {
  if (value == null || value === '') return '';
  const start = '<c r="' + address + '"';
  // Explicit inline text preserves long IDs, leading zeros and literal formula-like strings.
  if (typeof value !== 'number') return start + (format === 'header' ? ' s="1"' : '') +
    ' t="inlineStr"><is><t xml:space="preserve">' + escapeText(String(value)) + '</t></is></c>';
  if (!Number.isFinite(value)) throw new Error(address + ' 的数值无效');
  if (format === 'datetime') {
    // Excel stores wall time without a zone. Use the offset at the event, including historical DST.
    const serial = (value - new Date(value).getTimezoneOffset() * 60000) / 86400000 + 25569;
    if (!(serial >= 2 && serial < 2958466)) throw new Error(address + ' 的时间超出 Excel 范围');
    value = serial < 61 ? serial - 1 : serial; // Excel treats 1900 as a leap year.
  }
  const style = format === 'datetime' ? 2 : format === 'percent' ? 3 : format === 'integer' ? 4 : 0;
  return start + ' s="' + style + '"><v>' + value + '</v></c>';
}

function* worksheet({ columns, rows }) {
  const names = columns.map((_, i) => columnName(i));
  const range = 'A1:' + names[names.length - 1] + (rows.length + 1);
  let chunk = xml + '<worksheet xmlns="' + spreadsheet + '"><dimension ref="' + range + '"/>' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="16"/><cols>' + columns.map((col, i) =>
      '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + columnWidth(col) + '" customWidth="1"/>').join('') +
    '</cols><sheetData><row r="1" ht="23" customHeight="1">' +
    columns.map(({ label }, i) => cell(names[i] + '1', label, 'header')).join('') + '</row>';
  for (let i = 0; i < rows.length; i++) {
    const values = rows[i], row = i + 2;
    if (!Array.isArray(values) || values.length > columns.length) throw new Error('第 ' + row + ' 行与 Excel 列不匹配');
    chunk += '<row r="' + row + '">';
    for (let j = 0; j < values.length; j++) chunk += cell(names[j] + row, values[j], columns[j].format);
    chunk += '</row>';
    if (chunk.length >= 65536) {
      yield chunk;
      chunk = '';
    }
  }
  yield chunk + '</sheetData><autoFilter ref="' + range + '"/></worksheet>';
}

function relationships(entries) {
  return xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    entries.map(([type, target], i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + relations + '/' + type + '" Target="' + target + '"/>').join('') +
    '</Relationships>';
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

// ZIP32. Feed chunks directly to the native compressor to bound temporary XML memory.
// Browsers without raw DEFLATE can still generate a valid uncompressed workbook.
async function zip(files) {
  const encoder = new TextEncoder();
  const parts = [], directory = [];
  let offset = 0;
  for (const [path, chunks] of files) {
    const name = encoder.encode(path), iterator = chunks[Symbol.iterator]();
    let compressor, crc = -1, size = 0;
    try { compressor = new CompressionStream('deflate-raw'); } catch { /* Store instead. */ }
    const stream = new ReadableStream({
      pull(controller) {
        const { value, done } = iterator.next();
        if (done) return controller.close();
        const bytes = encoder.encode(value);
        size += bytes.length;
        if (size > 0xffffffff) throw new Error('工作表过大，请缩小导出范围');
        for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
        controller.enqueue(bytes);
      },
    });
    const data = await new Response(compressor ? stream.pipeThrough(compressor) : stream).blob();
    const header = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x800, true);
    header.setUint16(8, compressor ? 8 : 0, true);
    header.setUint16(12, 0x21, true);
    header.setUint32(14, ~crc, true);
    header.setUint32(18, data.size, true);
    header.setUint32(22, size, true);
    header.setUint16(26, name.length, true);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(header.buffer, 4));
    entry.setUint32(42, offset, true);
    parts.push(header, name, data);
    directory.push(entry, name);
    offset += header.byteLength + name.length + data.size;
    if (offset > 0xffffffff) throw new Error('工作簿过大，请缩小导出范围');
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directory.reduce((sum, part) => sum + part.byteLength, 0), true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: mime });
}

/** Numbers stay numeric. Pass identifiers as strings and local-display dates as epoch milliseconds. */
export async function createWorkbook(sheets) {
  if (!Array.isArray(sheets) || !sheets.length || sheets.length > 65529) throw new Error('工作表数量无效');
  const names = new Set();
  for (const { name, columns, rows } of sheets) {
    if (typeof name !== 'string' || !name.trim() || name.length > 31 || /[\u0000-\u001f\\/:?*[\]]|^'|'$/.test(name) ||
      names.has(name.toLowerCase())) throw new Error('工作表名称无效或重复');
    names.add(name.toLowerCase());
    if (!Array.isArray(columns) || !columns.length || columns.length > 16384 ||
      columns.some(col => !col || typeof col.label !== 'string')) throw new Error('Excel 列定义无效');
    if (!Array.isArray(rows) || rows.length > 1048575) throw new Error('工作表最多支持 1048575 行数据，请缩小导出范围');
  }
  const paths = sheets.map((_, i) => 'worksheets/sheet' + (i + 1) + '.xml');
  const types = [['workbook.xml', 'sheet.main'], ['styles.xml', 'styles'], ...paths.map(path => [path, 'worksheet'])];
  const manifest = xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    types.map(([path, type]) => '<Override PartName="/xl/' + path + '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' + type + '+xml"/>').join('') + '</Types>';
  const workbook = xml + '<workbook xmlns="' + spreadsheet + '" xmlns:r="' + relations + '"><sheets>' +
    sheets.map(({ name }, i) => '<sheet name="' + escapeText(name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') +
    '</sheets></workbook>';
  return zip([
    ['[Content_Types].xml', [manifest]],
    ['_rels/.rels', [relationships([['officeDocument', 'xl/workbook.xml']])]],
    ['xl/workbook.xml', [workbook]],
    ['xl/_rels/workbook.xml.rels', [relationships([...paths.map(path => ['worksheet', path]), ['styles', 'styles.xml']])]],
    ['xl/styles.xml', [styles]],
    ...sheets.map((sheet, i) => ['xl/' + paths[i], worksheet(sheet)]),
  ]);
}
