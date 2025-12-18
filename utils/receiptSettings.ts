import type { PaperSize, ReceiptHeader } from './escpos';

const KEY = 'mkasir_receipt_settings';

export interface ReceiptSettingsStored extends ReceiptHeader {
  paperSize: PaperSize;
  printerName: string;
}

const DEFAULTS: ReceiptSettingsStored = {
  storeName: 'Toko Berkah Jaya',
  address: 'Jl. Raya Merdeka No. 123, Jakarta Pusat',
  phone: '021-12345678',
  footerNote: 'Terima kasih atas kunjungan Anda',
  paperSize: '58mm',
  printerName: 'Thermal Printer 01',
};

export function loadReceiptSettings(): ReceiptSettingsStored {
  if (typeof window === 'undefined') return DEFAULTS;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<ReceiptSettingsStored>;
    return {
      ...DEFAULTS,
      ...parsed,
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveReceiptSettings(next: ReceiptSettingsStored): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}


