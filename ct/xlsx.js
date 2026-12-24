/* Control tower prototype: writes a small Excel workbook in the browser, with no library and nothing sent anywhere.
   A sheet is { name, cols: [widths], rows: [[cell]], freeze: rows kept in view, filter: range with filter buttons, land: landscape }.
   A cell is a value, or { v: value, s: style, f: formula }. No DOM access, so it also runs in Node. */
(function (root) {
  'use strict';
  // name: [number format id, font, fill, border, alignment]
  var FMT = { 164: '"$"#,##0', 165: '"$"#,##0.00', 166: '0.0%', 167: 'ddd d mmm yyyy', 168: '+#,##0;-#,##0;"same"', 169: '+"$"#,##0;-"$"#,##0;"same"', 170: '+0.0" points";-0.0" points";"same"', 172: '#,##0.0', 171: '+"$"#,##0.00;-"$"#,##0.00;"same"' };
  var STYLE = {
    text: [0, 0, 0, 0, 'l'], title: [0, 1, 0, 0, ''], sub: [0, 2, 0, 0, ''], head: [0, 3, 2, 1, 'w'], headr: [0, 3, 2, 1, 'r'], sec: [0, 4, 0, 0, ''], bold: [0, 4, 0, 0, 'l'], note: [0, 2, 0, 0, 'l'],
    int: [3, 0, 0, 0, ''], usd: [164, 0, 0, 0, ''], usd2: [165, 0, 0, 0, ''], pct: [166, 0, 0, 0, ''], date: [167, 0, 0, 0, 'd'],
    dint: [168, 0, 0, 0, ''], dusd: [169, 0, 0, 0, ''], dusd2: [171, 0, 0, 0, ''], dpct: [170, 0, 0, 0, ''],
    tint: [3, 4, 0, 2, ''], tusd: [164, 4, 0, 2, ''], tpct: [166, 4, 0, 2, ''], ttext: [0, 4, 0, 2, ''], tdint: [168, 4, 0, 2, ''], dec: [172, 0, 0, 0, ''], tdec: [172, 4, 0, 2, ''], tdusd: [169, 4, 0, 2, ''], mark: [0, 4, 3, 0, 'l'], num: [0, 0, 0, 0, 'r']
  }, NAMES = Object.keys(STYLE);
  var ALIGN = { l: '<alignment vertical="top" wrapText="1"/>', w: '<alignment vertical="center" wrapText="1"/>', r: '<alignment horizontal="right" vertical="center" wrapText="1"/>', d: '<alignment horizontal="left"/>' };
  function esc(t) { return String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function col(i) { var s = ''; i++; while (i) { s = String.fromCharCode(65 + (i - 1) % 26) + s; i = Math.floor((i - 1) / 26); } return s; }
  var HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006/';
  function styles() {
    var font = function (sz, c, b) { return '<font>' + (b ? '<b/>' : '') + '<sz val="' + sz + '"/><color rgb="FF' + c + '"/><name val="Arial"/><family val="2"/></font>'; }, fill = function (c) { return '<fill><patternFill patternType="solid"><fgColor rgb="FF' + c + '"/><bgColor indexed="64"/></patternFill></fill>'; };
    return HEAD + '<styleSheet xmlns="' + NS + '"><numFmts count="' + Object.keys(FMT).length + '">' + Object.keys(FMT).map(function (k) { return '<numFmt numFmtId="' + k + '" formatCode="' + esc(FMT[k]) + '"/>'; }).join('') + '</numFmts>' +
      '<fonts count="5">' + font(10, '1A2130') + font(15, '1A2130', 1) + font(10, '667085') + font(10, 'FFFFFF', 1) + font(10, '1A2130', 1) + '</fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fill('1F2937') + fill('E6F4EC') + '</fills>' +
      '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF1F2937"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF1A2130"/></top><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + NAMES.length + '">' + NAMES.map(function (n) { var s = STYLE[n]; return '<xf numFmtId="' + s[0] + '" fontId="' + s[1] + '" fillId="' + s[2] + '" borderId="' + s[3] + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"' + (s[4] ? ' applyAlignment="1">' + ALIGN[s[4]] + '</xf>' : '/>'); }).join('') + '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
  function cellXml(c, ref) {
    if (c === null || c === undefined || c === '') return ''; if (typeof c !== 'object' || c instanceof Date) c = { v: c };
    var v = c.v, s = c.s; if (v instanceof Date) { v = Math.round(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()) / 864e5) + 25569; s = s || 'date'; }
    var a = ' r="' + ref + '" s="' + NAMES.indexOf(s || (typeof v === 'number' ? 'int' : 'text')) + '"';
    if (v === null || v === undefined || v === '' || (typeof v === 'number' && !isFinite(v))) return '<c' + a + '/>';
    if (typeof v === 'number') return '<c' + a + '>' + (c.f ? '<f>' + esc(c.f) + '</f>' : '') + '<v>' + v + '</v></c>';
    return '<c' + a + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
  }
  function sheetXml(sh, first) {
    var fr = sh.freeze || 0;
    return HEAD + '<worksheet xmlns="' + NS + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="' + (sh.grid ? 1 : 0) + '"' + (first ? ' tabSelected="1"' : '') + ' workbookViewId="0">' + (fr ? '<pane ySplit="' + fr + '" topLeftCell="A' + (fr + 1) + '" activePane="bottomLeft" state="frozen"/>' : '') + '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16" customHeight="1"/>' +
      '<cols>' + sh.cols.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' +
      sh.rows.map(function (r, i) { var h = (sh.heights || {})[i]; return '<row r="' + (i + 1) + '"' + (h ? ' ht="' + h + '" customHeight="1"' : '') + '>' + r.map(function (c, j) { return cellXml(c, col(j) + (i + 1)); }).join('') + '</row>'; }).join('') + '</sheetData>' + (sh.filter ? '<autoFilter ref="' + sh.filter + '"/>' : '') +
      ((sh.merge || []).length ? '<mergeCells count="' + sh.merge.length + '">' + sh.merge.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join('') + '</mergeCells>' : '') +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="' + (sh.land ? 'landscape' : 'portrait') + '" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }
  var table = null;
  function crc(b) {
    if (!table) { table = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } }
    var x = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) x = table[(x ^ b[i]) & 255] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(files) {      // stored, not compressed: the files are small
    var enc = new TextEncoder(), parts = [], dir = [], at = 0, d = new Date(), tm = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, dt = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
    var rec = function (sig, list) { var n = list.reduce(function (s, x) { return s + x[1]; }, 4), b = new Uint8Array(n), v = new DataView(b.buffer), p = 4; v.setUint32(0, sig, true); list.forEach(function (x) { if (x[1] === 2) v.setUint16(p, x[0], true); else v.setUint32(p, x[0], true); p += x[1]; }); return b; };
    files.forEach(function (f) {
      var nm = enc.encode(f[0]), b = enc.encode(f[1]), c = crc(b), common = [[20, 2], [0x0800, 2], [0, 2], [tm, 2], [dt, 2], [c, 4], [b.length, 4], [b.length, 4], [nm.length, 2], [0, 2]];
      dir.push(rec(0x02014b50, [[20, 2]].concat(common, [[0, 2], [0, 2], [0, 2], [0, 4], [at, 4]])), nm);
      [rec(0x04034b50, common), nm, b].forEach(function (x) { parts.push(x); at += x.length; });
    });
    var size = dir.reduce(function (s, x) { return s + x.length; }, 0), all = parts.concat(dir, [rec(0x06054b50, [[0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]])]);
    var out = new Uint8Array(all.reduce(function (s, x) { return s + x.length; }, 0)), p = 0; all.forEach(function (x) { out.set(x, p); p += x.length; }); return out;
  }
  function build(sheets) {
    var ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    return zip([
      ['[Content_Types].xml', HEAD + '<Types xmlns="' + PKG + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + ct + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + ct + 'styles+xml"/>' + sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + ct + 'worksheet+xml"/>'; }).join('') + '</Types>'],
      ['_rels/.rels', HEAD + '<Relationships xmlns="' + PKG + 'relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', HEAD + '<workbook xmlns="' + NS + '" xmlns:r="' + REL + '"><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'],
      ['xl/_rels/workbook.xml.rels', HEAD + '<Relationships xmlns="' + PKG + 'relationships">' + sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', styles()]
    ].concat(sheets.map(function (s, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXml(s, !i)]; })));
  }
  var api = { build: build, col: col };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CTXlsx = api;
})(typeof window !== 'undefined' ? window : this);
