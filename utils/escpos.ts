export type PaperSize = '58mm' | '80mm';

export interface ReceiptHeader {
  storeName: string;
  address: string;
  phone: string;
  footerNote: string;
}

export interface ReceiptItem {
  name: string;
  qty: number;
  price: number;
  total: number;
}

export interface ReceiptTotals {
  subtotal: number;
  discount?: number;
  tax?: number;
  extra?: number;
  grandTotal: number;
  paid: number;
  change: number;
  paymentMethod?: string;
}

const WIDTH_58 = 32;
const WIDTH_80 = 48;

function lineWidth(paper: PaperSize): number {
  return paper === '80mm' ? WIDTH_80 : WIDTH_58;
}

function padRight(s: string, len: number): string {
  const str = s ?? '';
  if (str.length >= len) return str.slice(0, len);
  return str + ' '.repeat(len - str.length);
}

function padLeft(s: string, len: number): string {
  const str = s ?? '';
  if (str.length >= len) return str.slice(0, len);
  return ' '.repeat(len - str.length) + str;
}

function wrapText(s: string, width: number): string[] {
  const out: string[] = [];
  const text = (s ?? '').trim();
  if (!text) return out;
  let i = 0;
  while (i < text.length) {
    out.push(text.slice(i, i + width));
    i += width;
  }
  return out;
}

function rupiah(n: number): string {
  // Keep output ASCII-friendly for ESC/POS printers (avoid NBSP, locale symbols).
  const v = Math.round(Number.isFinite(n) ? n : 0);
  const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = v < 0 ? '-' : '';
  return `${sign}Rp ${s}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function textBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/**
 * Build ESC/POS bytes (mostly text mode) for a receipt.
 * Works best with printers in "Font A" default; widths are approximate.
 */
export function buildEscposReceipt(params: {
  paperSize: PaperSize;
  header: ReceiptHeader;
  trxId: string;
  date: string;
  items: ReceiptItem[];
  totals: ReceiptTotals;
}): { bytes: Uint8Array; base64: string } {
  const w = lineWidth(params.paperSize);

  const ESC = '\x1B';
  const GS = '\x1D';

  const init = `${ESC}@`;
  const alignLeft = `${ESC}a\x00`;
  const alignCenter = `${ESC}a\x01`;
  const boldOn = `${ESC}E\x01`;
  const boldOff = `${ESC}E\x00`;
  const cut = `${GS}V\x00`;

  const lines: string[] = [];

  lines.push(init);
  lines.push(alignCenter);
  lines.push(boldOn + params.header.storeName.toUpperCase() + boldOff);
  wrapText(params.header.address, w).forEach((l) => lines.push(l));
  if (params.header.phone) lines.push(params.header.phone);
  lines.push('-'.repeat(w));

  lines.push(alignLeft);
  lines.push(`TRX: ${params.trxId}`);
  lines.push(`Tanggal: ${params.date}`);
  lines.push('-'.repeat(w));

  // Items: name on its own line (wrapped), then qty x price and total on next line
  for (const it of params.items) {
    wrapText(it.name, w).forEach((l) => lines.push(l));
    const left = `${it.qty} x ${rupiah(it.price)}`;
    const right = rupiah(it.total);
    lines.push(padRight(left, w - Math.min(w, right.length) - 1) + ' ' + padLeft(right, Math.min(w, right.length)));
  }

  lines.push('-'.repeat(w));

  const row = (label: string, value: string) => {
    const left = label;
    const right = value;
    const space = Math.max(1, w - left.length - right.length);
    lines.push(left + ' '.repeat(space) + right);
  };

  row('Subtotal', rupiah(params.totals.subtotal));
  if ((params.totals.discount ?? 0) > 0) row('Diskon', `-${rupiah(params.totals.discount ?? 0)}`);
  if ((params.totals.tax ?? 0) > 0) row('Pajak', rupiah(params.totals.tax ?? 0));
  if ((params.totals.extra ?? 0) > 0) row('Biaya lain', rupiah(params.totals.extra ?? 0));

  lines.push('-'.repeat(w));
  lines.push(boldOn);
  row('TOTAL', rupiah(params.totals.grandTotal));
  lines.push(boldOff);

  const method = params.totals.paymentMethod ? ` (${params.totals.paymentMethod})` : '';
  row(`Bayar${method}`, rupiah(params.totals.paid));
  row('Kembalian', rupiah(params.totals.change));

  lines.push('-'.repeat(w));
  lines.push(alignCenter);
  wrapText(params.header.footerNote, w).forEach((l) => lines.push(l));
  lines.push('\n\n');
  lines.push(cut);

  const joined = lines.join('\n');
  const bytes = textBytes(joined);
  return { bytes, base64: bytesToBase64(bytes) };
}


