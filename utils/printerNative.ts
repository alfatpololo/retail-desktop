import { buildEscposReceipt, type PaperSize, type ReceiptHeader, type ReceiptItem, type ReceiptTotals } from './escpos';
import { isTauriRuntime, tauriInvoke } from './tauri';

export type PrinterConnectionType = 'system' | 'usb' | 'bluetooth' | 'lan';

export interface PrinterConnectionDetails {
  // For USB/Bluetooth in desktop app: treated as serial port (COMx / /dev/tty.*)
  serialPort?: string;
  baudRate?: number;

  // For LAN: raw TCP 9100 printers
  host?: string;
  port?: number;
}

export interface PrinterConnectionState {
  isConnected: boolean;
  type: PrinterConnectionType;
  deviceName?: string;
  lastUpdated?: string;
  details?: PrinterConnectionDetails;
}

export async function listSerialPorts(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<string[]>('list_serial_ports');
}

export async function printReceiptNative(params: {
  connection: PrinterConnectionState;
  paperSize: PaperSize;
  header: ReceiptHeader;
  trxId: string;
  date: string;
  items: ReceiptItem[];
  totals: ReceiptTotals;
}): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error('Not running in Tauri');
  }

  const { base64 } = buildEscposReceipt({
    paperSize: params.paperSize,
    header: params.header,
    trxId: params.trxId,
    date: params.date,
    items: params.items,
    totals: params.totals,
  });

  const conn = params.connection;

  if (conn.type === 'lan') {
    const host = conn.details?.host;
    const port = conn.details?.port ?? 9100;
    if (!host) throw new Error('Host printer LAN belum diisi');
    await tauriInvoke('print_escpos_network', { host, port, dataBase64: base64 });
    return;
  }

  if (conn.type === 'usb' || conn.type === 'bluetooth') {
    const serialPort = conn.details?.serialPort;
    const baudRate = conn.details?.baudRate ?? 9600;
    if (!serialPort) throw new Error('Serial port belum dipilih');
    await tauriInvoke('print_escpos_serial', {
      port: serialPort,
      baudRate,
      dataBase64: base64,
    });
    return;
  }

  throw new Error('Connection type tidak didukung untuk native print');
}


