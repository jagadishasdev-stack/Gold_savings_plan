import PDFDocument from 'pdfkit';

const GOLD = '#9A7746';
const INK = '#1C1917';
const MUTED = '#78716C';
const LINE = '#E7E0D5';
const ZEBRA = '#FAF7F2';

/** The built-in PDF fonts cannot draw "₹", so amounts use the "Rs." prefix. */
export function pdfMoney(v: string | number) {
  const [i, f] = Number(v).toFixed(2).split('.');
  const neg = i.startsWith('-');
  const d = neg ? i.slice(1) : i;
  const grouped = d.length > 3 ? `${d.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${d.slice(-3)}` : d;
  return `${neg ? '-' : ''}Rs. ${grouped}${f === '00' ? '' : `.${f}`}`;
}

function toBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

function header(doc: PDFKit.PDFDocument, store: string, title: string, subtitle: string) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(8.5).text(title.toUpperCase(), left, 40, { characterSpacing: 1.5 });
  doc.fillColor(INK).font('Times-Bold').fontSize(20).text(store, left, 54);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(subtitle, left, doc.y + 2, { width });
  doc.moveTo(left, doc.y + 8).lineTo(left + width, doc.y + 8).strokeColor(GOLD).lineWidth(0.8).stroke();
  doc.y += 18;
}

function footer(doc: PDFKit.PDFDocument, generated: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - 30;
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(`Generated ${generated}  ·  Page ${i + 1} of ${range.count}`, doc.page.margins.left, y, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right, align: 'right' });
    doc.page.margins.bottom = bottom;
  }
}

/** Two-column "label  value" summary, e.g. the Daily Business Summary. */
export async function summaryPdf(opts: { store: string; title: string; subtitle: string; rows: [string, string | number][]; moneyLabels: Set<string>; generated: string }) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true, info: { Title: opts.title } });
  header(doc, opts.store, opts.title, opts.subtitle);
  const left = 50;
  const width = doc.page.width - 100;
  for (const [i, [label, value]] of opts.rows.entries()) {
    if (doc.y > doc.page.height - 80) doc.addPage();
    const y = doc.y;
    if (i % 2 === 0) doc.rect(left, y - 3, width, 20).fill(ZEBRA);
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(label, left + 8, y + 2, { width: width / 2 });
    const shown = opts.moneyLabels.has(label) || label.startsWith('Collection ·') ? pdfMoney(value) : String(value);
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor(INK).text(shown, left + width / 2, y + 2, { width: width / 2 - 8, align: 'right' });
    doc.y = y + 20;
  }
  footer(doc, opts.generated);
  return toBuffer(doc);
}

/** Paginated landscape table for tabular reports. Long cells are truncated to one line. */
export async function tablePdf(opts: { store: string; title: string; subtitle: string; headers: string[]; rows: unknown[][]; generated: string }) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true, info: { Title: opts.title } });
  header(doc, opts.store, opts.title, opts.subtitle);
  const left = 36;
  const width = doc.page.width - 72;
  const sample = opts.rows.slice(0, 200);
  const weights = opts.headers.map((h, j) => Math.min(40, Math.max(h.length, ...sample.map((r) => String(r[j] ?? '').length), 4)));
  const total = weights.reduce((a, b) => a + b, 0);
  const cols = weights.map((w) => (w / total) * width);
  const fontSize = opts.headers.length > 9 ? 7 : 8;

  const drawHeader = () => {
    const y = doc.y;
    doc.rect(left, y - 2, width, 16).fill(INK);
    let x = left;
    opts.headers.forEach((h, j) => {
      doc.font('Helvetica-Bold').fontSize(fontSize).fillColor('#FFFFFF').text(h, x + 3, y + 2, { width: cols[j] - 6, lineBreak: false, ellipsis: true });
      x += cols[j];
    });
    doc.y = y + 16;
  };
  drawHeader();
  opts.rows.forEach((row, i) => {
    if (doc.y > doc.page.height - 60) {
      doc.addPage();
      doc.y = 40;
      drawHeader();
    }
    const y = doc.y;
    if (i % 2 === 1) doc.rect(left, y - 1, width, 14).fill(ZEBRA);
    let x = left;
    row.forEach((cell, j) => {
      doc.font('Helvetica').fontSize(fontSize).fillColor(INK).text(cell === null || cell === undefined ? '' : String(cell), x + 3, y + 2, { width: cols[j] - 6, lineBreak: false, ellipsis: true });
      x += cols[j];
    });
    doc.y = y + 14;
  });
  doc.moveTo(left, doc.y + 2).lineTo(left + width, doc.y + 2).strokeColor(LINE).lineWidth(0.5).stroke();
  if (!opts.rows.length) doc.font('Helvetica').fontSize(10).fillColor(MUTED).text('No records for the selected filters.', left, doc.y + 12);
  footer(doc, opts.generated);
  return toBuffer(doc);
}
