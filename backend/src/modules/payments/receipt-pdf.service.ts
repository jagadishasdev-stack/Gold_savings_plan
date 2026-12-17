import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { formatDisplayDate, formatDisplayDateTime } from '../../common/utils/dates';
import { formatINR } from '../../common/utils/money';
import { maskMobile } from '../../common/utils/mask';

const GOLD = '#9A7746';
const INK = '#1C1917';
const MUTED = '#78716C';
const LINE = '#E7E0D5';

const METHOD_LABEL: Record<string, string> = { UPI: 'UPI', CARD: 'Card', NET_BANKING: 'Net Banking', WALLET: 'Wallet', CASH: 'Cash', BANK_TRANSFER: 'Bank Transfer', OTHER: 'Other' };

/** Server-rendered PDFs (receipts and statements) so downloads are consistent across devices. */
@Injectable()
export class ReceiptPdfService {
  private toBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.end();
    });
  }

  private header(doc: PDFKit.PDFDocument, store: { name: string; address?: string | null; supportPhone?: string | null; gstin?: string | null }, title: string) {
    doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(9).text(title.toUpperCase(), 50, 50, { characterSpacing: 2 });
    doc.fillColor(INK).font('Times-Bold').fontSize(22).text(store.name, 50, 66);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED);
    if (store.address) doc.text(store.address, 50, 94, { width: 300 });
    const meta = [store.supportPhone && `Tel ${store.supportPhone}`, store.gstin && `GSTIN ${store.gstin}`].filter(Boolean).join('  ·  ');
    if (meta) doc.text(meta, 50, doc.y + 2);
    doc.moveTo(50, doc.y + 14).lineTo(545, doc.y + 14).strokeColor(GOLD).lineWidth(0.8).stroke();
    doc.y += 30;
  }

  private row(doc: PDFKit.PDFDocument, label: string, value: string, y: number) {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(label, 50, y, { width: 180 });
    doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(value, 230, y, { width: 315, align: 'right' });
    doc.moveTo(50, y + 20).lineTo(545, y + 20).strokeColor(LINE).lineWidth(0.5).stroke();
  }

  async receipt(r: {
    receiptNumber: string; status: string; amount: any; method: string | null; channel: string; paidAt: Date | null; transactionId: string;
    installment: { sequence: number }; installmentCount: number; enrollmentNumber: string; schemeName: string;
    gold?: { purity: string | null; rate: Prisma.Decimal; rateAt: Date | null; weight: Prisma.Decimal } | null;
    customer: { name: string; mobile: string; customerCode: string }; branch: { name: string } | null;
    store: { name: string; address: string | null; supportPhone: string | null; gstin: string | null; websiteUrl: string | null };
  }): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Receipt ${r.receiptNumber}`, Author: r.store.name } });
    this.header(doc, r.store, 'Payment Receipt');

    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Amount received', 50, doc.y);
    doc.font('Times-Bold').fontSize(30).fillColor(INK).text(formatINR(r.amount), 50, doc.y + 4);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(r.status === 'SUCCESS' ? '#2F6B4F' : '#B42318').text(r.status === 'SUCCESS' ? 'PAID' : r.status, 50, doc.y + 4, { characterSpacing: 1.5 });

    let y = doc.y + 24;
    const rows: [string, string][] = [
      ['Receipt number', r.receiptNumber],
      ['Payment date', r.paidAt ? formatDisplayDateTime(r.paidAt) : '—'],
      ['Customer', `${r.customer.name} (${r.customer.customerCode})`],
      ['Mobile', maskMobile(r.customer.mobile)],
      ['Scheme', r.schemeName],
      ['Enrollment', r.enrollmentNumber],
      ['Installment', `${r.installment.sequence} of ${r.installmentCount}`],
      ['Payment method', `${METHOD_LABEL[r.method ?? ''] ?? '—'}${r.channel === 'COUNTER' ? ' (at showroom)' : ''}`],
      ['Transaction ID', r.transactionId],
      ...(r.gold ? ([['Gold credited', `${r.gold.weight.toFixed(6)} g ${r.gold.purity?.replace('K', '')}K at ₹${r.gold.rate.toFixed(2)}/g (rate of ${formatDisplayDateTime(r.gold.rateAt!)})`]] as [string, string][]) : []),
      ['Branch', r.branch?.name ?? '—'],
    ];
    for (const [label, value] of rows) {
      this.row(doc, label, value, y);
      y += 28;
    }
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(
      'This is a computer-generated receipt and does not require a signature. Amounts are held towards your jewellery purchase under the scheme terms you accepted.',
      50, y + 20, { width: 495 },
    );
    if (r.store.websiteUrl) doc.text(r.store.websiteUrl, 50, doc.y + 6);
    return this.toBuffer(doc);
  }

  async statement(input: {
    store: { name: string; address: string | null; supportPhone: string | null; gstin: string | null };
    customer: { fullName: string; customerCode: string; mobile: string };
    period: string;
    entries: { createdAt: Date; description: string; direction: string; amount: any; balanceAfter: any; entryNumber: string; reference: string | null; enrollment: { enrollmentNumber: string } }[];
  }): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: 'Savings statement', Author: input.store.name } });
    this.header(doc, input.store, 'Savings Statement');
    doc.font('Helvetica').fontSize(10).fillColor(INK).text(`${input.customer.fullName} · ${input.customer.customerCode} · ${maskMobile(input.customer.mobile)}`, 50, doc.y);
    doc.fontSize(9).fillColor(MUTED).text(input.period, 50, doc.y + 2);
    doc.y += 14;

    const cols = [50, 118, 290, 355, 420, 485];
    const head = ['Date', 'Description', 'Debit', 'Credit', 'Balance', 'Reference'];
    const drawHead = () => {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED);
      head.forEach((h, i) => doc.text(h.toUpperCase(), cols[i], doc.y, { width: (cols[i + 1] ?? 545) - cols[i] - 6, lineBreak: false, continued: false }));
      doc.y += 14;
      doc.moveTo(50, doc.y - 3).lineTo(545, doc.y - 3).strokeColor(GOLD).lineWidth(0.5).stroke();
    };
    drawHead();
    doc.font('Helvetica').fontSize(8.5).fillColor(INK);
    for (const e of input.entries) {
      if (doc.y > 770) {
        doc.addPage();
        drawHead();
        doc.font('Helvetica').fontSize(8.5).fillColor(INK);
      }
      const y = doc.y;
      const cells = [
        formatDisplayDate(e.createdAt),
        e.description,
        e.direction === 'DEBIT' ? formatINR(e.amount) : '',
        e.direction === 'CREDIT' ? formatINR(e.amount) : '',
        formatINR(e.balanceAfter),
        e.reference ?? e.entryNumber,
      ];
      cells.forEach((c, i) => doc.text(c, cols[i], y, { width: (cols[i + 1] ?? 545) - cols[i] - 6, height: 22, ellipsis: true }));
      doc.y = y + 24;
      doc.moveTo(50, doc.y - 4).lineTo(545, doc.y - 4).strokeColor(LINE).lineWidth(0.4).stroke();
    }
    if (!input.entries.length) doc.fillColor(MUTED).text('No ledger entries in this period.', 50, doc.y + 6);
    return this.toBuffer(doc);
  }
}
