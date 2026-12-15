/* Pure file writers shared by the export worker and format verification tests. */
(function (root) {
  'use strict';
  const mime = {
    csv: 'text/csv;charset=utf-8', txt: 'text/plain;charset=utf-8',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pdf: 'application/pdf',
  };
  const clean = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  const xml = value => clean(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const relationships = entries => declaration + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    entries.map(([id, type, target]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`).join('') + '</Relationships>';
  const contentTypes = entries => declaration + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    entries.map(([part, type]) => `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join('') + '</Types>';

  function delimited(headers, rows, separator) {
    // Quote every field, preserve embedded newlines, and neutralize spreadsheet formulas.
    const cell = value => {
      let text = clean(value);
      if (typeof value !== 'number' && (/^[\s\uFEFF]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text))) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    return '\uFEFF' + [headers, ...rows].map(row => row.map(cell).join(separator)).join('\r\n') + '\r\n';
  }
  function columnName(index) {
    let name = '';
    for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
    return name;
  }
  async function xlsx(headers, rows) {
    if (headers.length > 16384 || rows.length > 1048575) throw new Error('Ce tableau dépasse la capacité d’une feuille Excel. Affinez les filtres.');
    if ([headers, ...rows].some(row => row.some(value => String(value ?? '').length > 32767))) {
      throw new Error('Une cellule dépasse 32 767 caractères. Utilisez CSV ou TXT pour conserver son contenu.');
    }
    const zip = new root.JSZip();
    zip.file('[Content_Types].xml', contentTypes([
      ['xl/workbook.xml', 'spreadsheetml.sheet.main'], ['xl/worksheets/sheet1.xml', 'spreadsheetml.worksheet'],
      ['xl/styles.xml', 'spreadsheetml.styles'],
    ]));
    zip.file('_rels/.rels', relationships([['rId1', 'officeDocument', 'xl/workbook.xml']]));
    zip.file('xl/workbook.xml', declaration + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Export" sheetId="1" r:id="rId1"/></sheets></workbook>');
    zip.file('xl/_rels/workbook.xml.rels', relationships([['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'styles', 'styles.xml']]));
    zip.file('xl/styles.xml', declaration + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
    const sheetRows = [headers, ...rows].map((row, r) => `<row r="${r + 1}">` + row.map((value, c) => {
      const ref = columnName(c) + (r + 1), style = r === 0 ? 1 : 0;
      // All strings are literal inline strings: phone numbers, leading zeroes and formulas stay intact.
      return typeof value === 'number' && Number.isFinite(value)
        ? `<c r="${ref}" s="${style}" t="n"><v>${value}</v></c>`
        : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    }).join('') + '</row>').join('');
    zip.file('xl/worksheets/sheet1.xml', declaration + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
      headers.map((_, c) => `<col min="${c + 1}" max="${c + 1}" width="24" customWidth="1"/>`).join('') +
      `</cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${columnName(headers.length - 1)}${rows.length + 1}"/></worksheet>`);
    return zip.generateAsync({ type: 'blob', mimeType: mime.xlsx, compression: 'DEFLATE' });
  }
  function wordParagraph(value, bold = false) {
    return '<w:p><w:r>' + (bold ? '<w:rPr><w:b/></w:rPr>' : '') +
      clean(value).split(/\r\n|\r|\n/).map(line => `<w:t xml:space="preserve">${xml(line)}</w:t>`).join('<w:br/>') + '</w:r></w:p>';
  }
  async function docx(headers, rows, title) {
    const zip = new root.JSZip();
    const wide = headers.length > 4, pageWidth = wide ? 16838 : 11906, pageHeight = wide ? 11906 : 16838;
    const width = pageWidth - 1440;
    // Word supports at most 63 columns in a table. Split wide exports without omitting any columns.
    const tables = [];
    for (let start = 0; start < headers.length; start += 8) {
      const count = Math.min(8, headers.length - start), cellWidth = Math.floor(width / count);
      const grid = Array.from({ length: count }, () => `<w:gridCol w:w="${cellWidth}"/>`).join('');
      tables.push((start ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '') +
        wordParagraph(headers.length > 8 ? `${title} — Colonnes ${start + 1} à ${start + count}` : title, true) +
        `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>` +
        ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side => `<w:${side} w:val="single" w:sz="4" w:color="CBD5E1"/>`).join('') +
        `</w:tblBorders></w:tblPr><w:tblGrid>${grid}</w:tblGrid>` +
        [headers, ...rows].map((row, r) => '<w:tr>' + (r === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : '') +
          row.slice(start, start + count).map(value => `<w:tc><w:tcPr><w:tcW w:w="${cellWidth}" w:type="dxa"/>${r === 0 ? '<w:shd w:fill="EFF6FF"/>' : ''}</w:tcPr>${wordParagraph(value, r === 0)}</w:tc>`).join('') +
          '</w:tr>').join('') + '</w:tbl>');
    }
    zip.file('[Content_Types].xml', contentTypes([['word/document.xml', 'wordprocessingml.document.main']]));
    zip.file('_rels/.rels', relationships([['rId1', 'officeDocument', 'word/document.xml']]));
    zip.file('word/document.xml', declaration + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + tables.join('') +
      `<w:sectPr><w:pgSz w:w="${pageWidth}" w:h="${pageHeight}"${wide ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`);
    return zip.generateAsync({ type: 'blob', mimeType: mime.docx, compression: 'DEFLATE' });
  }
  function pdfDefinition(headers, rows, title) {
    const content = [];
    // Column bands keep large exports readable, instead of shrinking dozens of columns onto A4.
    for (let start = 0; start < headers.length; start += 8) {
      const labels = headers.slice(start, start + 8);
      content.push({ text: headers.length > 8 ? `${title} — Colonnes ${start + 1} à ${start + labels.length}` : title,
        fontSize: 14, bold: true, margin: [0, 0, 0, 12], ...(start ? { pageBreak: 'before' } : {}) });
      // Star widths honor the longest unbreakable word and can overflow A4. Fix the
      // widths to the printable area, allowing for both cell paddings and borders.
      const pageWidth = headers.length > 4 ? 841.89 : 595.28;
      const columnWidth = (pageWidth - 56 - labels.length * 8 - 1) / labels.length;
      const wordLength = Math.max(8, Math.floor(columnWidth / 9));
      const wrap = value => clean(value).replace(new RegExp(`(\\S{${wordLength}})(?=\\S)`, 'gu'), '$1\u200B');
      const layout = { hLineWidth: i => i === 1 ? 1.2 : 0.4, vLineWidth: () => 0,
        hLineColor: i => i === 1 ? '#0F172A' : '#CBD5E1',
        paddingLeft: () => 4, paddingRight: () => 4, paddingTop: () => 4, paddingBottom: () => 4 };
      content.push({ layout, table: { headerRows: 1, widths: labels.map(() => columnWidth),
        body: [labels.map(label => ({ text: wrap(label), bold: true, fillColor: '#EFF6FF' })),
          ...rows.map(row => row.slice(start, start + 8).map(wrap))] } });
    }
    return { info: { title, author: 'Triplan' }, pageSize: 'A4', pageOrientation: headers.length > 4 ? 'landscape' : 'portrait',
      pageMargins: [28, 32, 28, 32], defaultStyle: { font: 'Roboto', fontSize: 9 }, content,
      footer: (page, pages) => ({ text: `${page} / ${pages}`, alignment: 'center', fontSize: 8, margin: [0, 10, 0, 0] }) };
  }
  async function build(format, headers, rows, title = 'Export du tableau') {
    if (!mime[format] || !headers.length) throw new Error('Choisissez un format et au moins une colonne.');
    if (format === 'csv' || format === 'txt') return new Blob([delimited(headers, rows, format === 'csv' ? ',' : '\t')], { type: mime[format] });
    if (format === 'xlsx') return xlsx(headers, rows);
    if (format === 'docx') return docx(headers, rows, title);
    return root.pdfMake.createPdf(pdfDefinition(headers, rows, title)).getBlob();
  }
  root.CrmNextTableExportFormats = { build, delimited, pdfDefinition };
})(typeof self !== 'undefined' ? self : globalThis);
