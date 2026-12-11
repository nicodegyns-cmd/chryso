/** Shared A4 layout for the Word-like editor and Puppeteer PDF. */
const DOCUMENT_PAGE_CSS = `
.doc-page {
  position: relative;
  width: 210mm;
  height: 297mm;
  min-height: 297mm;
  max-height: 297mm;
  overflow: hidden;
  margin: 0;
  padding: 0;
  background: #fff;
  color: #111;
  box-sizing: border-box;
  font-family: "Times New Roman", Times, serif;
  font-size: 12pt;
  line-height: 1.45;
}
.doc-page .doc-sheet {
  width: 210mm;
  height: 297mm;
  border-collapse: collapse;
  table-layout: fixed;
  margin: 0;
}
.doc-page .doc-sheet > tbody > tr > td,
.doc-page .doc-sheet > tr > td {
  border: none !important;
  padding: 0 !important;
  margin: 0;
  min-width: 0 !important;
  vertical-align: top;
  background: transparent;
}
.doc-page .doc-row-header,
.doc-page .doc-row-footer {
  height: 1px;
}
.doc-page .doc-row-body {
  height: 100%;
}
.doc-page .doc-header,
.doc-page .doc-footer,
.doc-page .doc-body {
  position: relative;
  isolation: isolate;
  box-sizing: border-box;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
}
.doc-page .doc-header {
  z-index: 3;
  padding: 8mm 18mm 5mm;
  overflow: hidden;
}
.doc-page .doc-footer {
  z-index: 3;
  padding: 5mm 18mm 12mm;
  overflow: hidden;
}
.doc-page .doc-body {
  z-index: 1;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  padding: 22mm 18mm;
}
.doc-page.has-header .doc-body { padding-top: 8mm; }
.doc-page.has-footer .doc-body { padding-bottom: 8mm; }
.doc-page .doc-header p,
.doc-page .doc-footer p { margin: 0; }
.doc-page .doc-header table {
  width: 100%;
  max-width: 100%;
  margin: 0;
  border-collapse: collapse;
}
.doc-page .doc-footer table,
.doc-page .doc-footer table.doc-layout {
  width: auto !important;
  max-width: 100%;
  margin: 0;
  border-collapse: collapse;
}
.doc-page .doc-header td,
.doc-page .doc-header th,
.doc-page .doc-footer td,
.doc-page .doc-footer th {
  border: none !important;
  padding: 1px 4px;
  vertical-align: middle;
}
.doc-page .doc-header img,
.doc-page .doc-footer img {
  position: static !important;
  float: none !important;
  top: auto !important;
  left: auto !important;
  right: auto !important;
  bottom: auto !important;
  z-index: auto !important;
  max-width: 100%;
  max-height: 28mm;
  width: auto;
  height: auto;
}
.doc-page .doc-icon {
  display: inline-block;
  vertical-align: middle;
  line-height: 0;
}
.doc-page .doc-icon svg { display: block; width: 100%; height: 100%; }
.doc-page img { max-width: 100%; height: auto; }
.doc-page .doc-body img[style*="position:absolute"],
.doc-page .doc-body img[style*="position: absolute"] { max-width: none; }
.doc-page p { margin: 0 0 8px; }
.doc-page h1 { font-size: 22pt; font-weight: 700; margin: 0 0 12px; line-height: 1.2; }
.doc-page h2 { font-size: 16pt; font-weight: 700; margin: 14px 0 8px; }
.doc-page h3 { font-size: 13pt; font-weight: 700; margin: 12px 0 6px; }
.doc-page h4 { font-size: 12pt; font-weight: 700; font-style: italic; margin: 10px 0 6px; }
.doc-page blockquote { border-left: 3px solid #111; margin: 12px 0; padding: 4px 0 4px 14px; color: #333; }
.doc-page hr { border: none; border-top: 1px solid #111; margin: 16px 0; }
.doc-page ul,
.doc-page ol { margin: 0 0 10px; padding-left: 24px; }
.doc-page a { color: #1d4ed8; }
.doc-page .doc-body table {
  width: 100%;
  border-collapse: collapse;
  margin: 12px 0;
}
.doc-page .doc-body td,
.doc-page .doc-body th {
  border: 1px solid #111;
  padding: 8px;
  min-width: 48px;
  vertical-align: top;
}
.doc-page .doc-body table.doc-layout {
  width: 100%;
  margin: 0;
}
.doc-page .doc-body table.doc-layout td,
.doc-page .doc-body table.doc-layout th {
  border: none;
  padding: 6px 10px;
  vertical-align: top;
}
.doc-page .doc-box { border: 1px solid #111; padding: 12px 14px; margin: 12px 0; }
.doc-page .doc-service-signature-slot { display: inline-block; margin: 8px 0; max-width: 100%; }
.doc-page .doc-service-signature-slot img { max-width: 100%; height: auto; }
.doc-page .doc-service-signature-caption { margin: 4px 0 0; font-size: 10pt; line-height: 1.3; }
.doc-page .doc-textbox { position: absolute; box-sizing: border-box; overflow: visible; padding: 8px; }
.doc-page .doc-textbox-inner { height: auto; }
.doc-page .doc-textbox-inner p { margin: 0 0 6px; }
`

module.exports = { DOCUMENT_PAGE_CSS }
