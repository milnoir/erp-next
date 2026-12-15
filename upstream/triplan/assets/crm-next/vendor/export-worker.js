/* File generation runs off the UI thread and is terminated on cancellation. */
'use strict';
importScripts('export-formats.js' + self.location.search);
self.onmessage = async ({ data }) => {
  try {
    if (data.format === 'xlsx' || data.format === 'docx') importScripts('table-export/jszip-3.10.2.min.js' + self.location.search);
    if (data.format === 'pdf') importScripts('table-export/pdfmake-0.3.12.min.js' + self.location.search, 'table-export/pdfmake-0.3.12-fonts.js' + self.location.search);
    const blob = await self.CrmNextTableExportFormats.build(data.format, data.headers, data.rows, data.title);
    self.postMessage({ blob });
  } catch (error) {
    self.postMessage({ error: error.message || 'Impossible de générer le fichier.' });
  }
};
