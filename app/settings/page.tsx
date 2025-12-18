'use client';

import { useState, useEffect } from 'react';
import Sidebar from '@/components/Sidebar';
import { PrinterConnectionType, usePrinter } from '@/components/PrinterProvider';
import { isTauriRuntime as isTauriRuntimeUtil } from '@/utils/tauri';
import {
  listSerialPorts,
  printReceiptNative,
  type PrinterConnectionState as NativePrinterState,
} from '@/utils/printerNative';
import { loadReceiptSettings, saveReceiptSettings } from '@/utils/receiptSettings';
import type { PaperSize } from '@/utils/escpos';

type ConnectionType = PrinterConnectionType;

type PrinterStatus = {
  type: 'success' | 'error' | 'info';
  message: string;
} | null;

export default function SettingsPage() {
  const [receiptSettings, setReceiptSettings] = useState<{
    storeName: string;
    address: string;
    phone: string;
    footerNote: string;
    paperSize: PaperSize;
    printer: string;
  }>(() => {
    const stored = loadReceiptSettings();
    return {
      storeName: stored.storeName,
      address: stored.address,
      phone: stored.phone,
      footerNote: stored.footerNote,
      paperSize: stored.paperSize,
      printer: stored.printerName,
    };
  });

  const [connectionType, setConnectionType] = useState<ConnectionType>('system');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [printerStatus, setPrinterStatus] = useState<PrinterStatus>(null);
  const { setConnection } = usePrinter();
  const [showSidebar, setShowSidebar] = useState(false); // mobile (< md)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true); // tablet (md, lg, xl, but not 2xl)

  const isTauriRuntime = isTauriRuntimeUtil();

  const [autoPrint, setAutoPrint] = useState(false);
  const [serialPorts, setSerialPorts] = useState<string[]>([]);
  const [selectedSerialPort, setSelectedSerialPort] = useState<string>('');
  const [baudRate, setBaudRate] = useState<string>('9600');
  const [lanHost, setLanHost] = useState<string>('');
  const [lanPort, setLanPort] = useState<string>('9100');

  const refreshSerialPorts = async () => {
    if (!isTauriRuntime) return;
    try {
      const ports = await listSerialPorts();
      setSerialPorts(ports);
      if (!selectedSerialPort && ports.length > 0) {
        setSelectedSerialPort(ports[0]);
      }
    } catch {
      // ignore
    }
  };

  // Reset sidebar state saat window resize untuk memastikan konsistensi
  useEffect(() => {
    const handleResize = () => {
      // Jika window menjadi 2xl atau lebih besar, reset tablet sidebar
      if (window.innerWidth >= 1536) {
        setSidebarCollapsed(true);
      }
      // Jika window menjadi md atau lebih kecil, reset mobile sidebar
      if (window.innerWidth < 768) {
        setShowSidebar(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const v = localStorage.getItem('auto_print') || '0';
      setAutoPrint(v === '1');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem('mkasir_printer_connection');
      if (!raw) return;
      const parsed = JSON.parse(raw) as any;
      const t = parsed?.type as ConnectionType | undefined;
      if (t) {
        setConnectionType(t);
        if (t === 'lan') {
          setLanHost(parsed?.details?.host || '');
          setLanPort(String(parsed?.details?.port ?? 9100));
        }
        if (t === 'usb' || t === 'bluetooth') {
          setSelectedSerialPort(parsed?.details?.serialPort || '');
          setBaudRate(String(parsed?.details?.baudRate ?? 9600));
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshSerialPorts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTauriRuntime]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveReceiptSettings({
      storeName: receiptSettings.storeName,
      address: receiptSettings.address,
      phone: receiptSettings.phone,
      footerNote: receiptSettings.footerNote,
      paperSize: receiptSettings.paperSize as any,
      printerName: receiptSettings.printer,
    });
    try {
      localStorage.setItem('auto_print', autoPrint ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleConnectPrinter = async () => {
    setPrinterStatus(null);
    setIsConnecting(true);

    try {
      // Desktop (Tauri): simpan konfigurasi untuk native print (ESC/POS)
      if (isTauriRuntime) {
        if (connectionType === 'system') {
          setPrinterStatus({
            type: 'info',
            message:
              'Mode sistem aktif. Saat cetak struk, aplikasi akan membuka dialog print dan menggunakan printer default OS.',
          });
          setConnection({
            isConnected: true,
            type: 'system',
            deviceName: 'Printer Default Sistem',
          });
          return;
        }

        if (connectionType === 'lan') {
          const host = lanHost.trim();
          const portNum = Number(lanPort || '9100') || 9100;
          if (!host) {
            setPrinterStatus({ type: 'error', message: 'IP/Host printer LAN wajib diisi.' });
            return;
          }
          setPrinterStatus({
            type: 'success',
            message: `Printer LAN disimpan: ${host}:${portNum}.`,
          });
          setConnection({
            isConnected: true,
            type: 'lan',
            deviceName: `${host}:${portNum}`,
            details: { host, port: portNum },
          });
          return;
        }

        // USB / Bluetooth -> serial port (COM / /dev/tty*)
        const portName = selectedSerialPort;
        const baud = Number(baudRate || '9600') || 9600;
        if (!portName) {
          setPrinterStatus({ type: 'error', message: 'Serial port belum dipilih.' });
          return;
        }
        setPrinterStatus({
          type: 'success',
          message: `Printer ${connectionType.toUpperCase()} disimpan: ${portName} (baud ${baud}).`,
        });
        setConnection({
          isConnected: true,
          type: connectionType,
          deviceName: portName,
          details: { serialPort: portName, baudRate: baud },
        });
        return;
      }

      if (connectionType === 'usb') {
        const hasWebUSB = typeof (navigator as any).usb !== 'undefined';
        if (!hasWebUSB) {
          setPrinterStatus({
            type: 'error',
            message: 'Browser tidak mendukung WebUSB. Gunakan Chrome dengan HTTPS / localhost.',
          });
          return;
        }

        // @ts-ignore: WebUSB tidak ada di lib DOM standar
        const device = await (navigator as any).usb.requestDevice({
          filters: [], // bisa diisi vendorId/productId jika sudah tahu printer
        });

        if (device) {
          const name = device.productName || 'Perangkat USB';
          setPrinterStatus({
            type: 'success',
            message: `Printer USB terhubung: ${name}.`,
          });
          setConnection({
            isConnected: true,
            type: 'usb',
            deviceName: name,
          });
        }
      } else if (connectionType === 'bluetooth') {
        const hasBluetooth = typeof (navigator as any).bluetooth !== 'undefined';
        if (!hasBluetooth) {
          setPrinterStatus({
            type: 'error',
            message: 'Browser tidak mendukung Web Bluetooth. Gunakan Chrome dengan HTTPS / localhost.',
          });
          return;
        }

        // @ts-ignore: Web Bluetooth tidak ada di lib DOM standar
        const device = await (navigator as any).bluetooth.requestDevice({
          acceptAllDevices: true,
        });

        if (device) {
          const name = device.name || 'Perangkat Bluetooth';
          setPrinterStatus({
            type: 'success',
            message: `Printer Bluetooth terhubung: ${name}.`,
          });
          setConnection({
            isConnected: true,
            type: 'bluetooth',
            deviceName: name,
          });
        }
      } else if (connectionType === 'lan') {
        setPrinterStatus({
          type: 'info',
          message:
            'Mode LAN butuh desktop app (Tauri) untuk kirim data ESC/POS via TCP. Di web browser tidak bisa kirim TCP raw ke printer.',
        });
      } else {
        // Sistem printer biasa (via driver OS)
        setPrinterStatus({
          type: 'info',
          message:
            'Mode sistem aktif. Saat cetak struk, browser akan membuka dialog print dan menggunakan printer default OS.',
        });
        setConnection({
          isConnected: true,
          type: 'system',
          deviceName: 'Printer Default Sistem',
        });
      }
    } catch (error: any) {
      if (error && error.name === 'NotFoundError') {
        setPrinterStatus({
          type: 'error',
          message: 'Perangkat tidak dipilih. Coba lagi dan pilih printer yang sesuai.',
        });
      } else {
        setPrinterStatus({
          type: 'error',
          message: 'Gagal menghubungkan ke printer. Coba cek kabel / pairing Bluetooth.',
        });
        setConnection({
          isConnected: false,
          type: connectionType,
        });
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleTestPrint = async () => {
    setPrinterStatus(null);
    setIsTesting(true);

    try {
      if (isTauriRuntime && connectionType !== 'system') {
        const conn: NativePrinterState = {
          isConnected: true,
          type: connectionType as any,
          deviceName: receiptSettings.printer,
          details:
            connectionType === 'lan'
              ? {
                  host: lanHost.trim(),
                  port: Number(lanPort || '9100') || 9100,
                }
              : {
                  serialPort: selectedSerialPort,
                  baudRate: Number(baudRate || '9600') || 9600,
                },
        };

        await printReceiptNative({
          connection: conn,
          paperSize: receiptSettings.paperSize as any,
          header: {
            storeName: receiptSettings.storeName,
            address: receiptSettings.address,
            phone: receiptSettings.phone,
            footerNote: receiptSettings.footerNote,
          },
          trxId: 'TEST-001',
          date: new Date().toLocaleString('id-ID'),
          items: [
            { name: 'Test Item A', qty: 1, price: 10000, total: 10000 },
            { name: 'Test Item B', qty: 2, price: 5000, total: 10000 },
          ],
          totals: {
            subtotal: 20000,
            grandTotal: 20000,
            paid: 20000,
            change: 0,
            paymentMethod: 'TEST',
          },
        });

        setPrinterStatus({
          type: 'success',
          message: 'Test print terkirim via native (ESC/POS).',
        });
        return;
      }

      if (connectionType === 'system') {
        // Untuk web biasa, paling aman menggunakan dialog print browser
        window.print();
        setPrinterStatus({
          type: 'info',
          message: 'Dialog print dibuka. Pilih printer thermal Anda lalu cetak struk.',
        });
      } else {
        // Di sini seharusnya kirim data ESC/POS ke printer melalui USB / Bluetooth.
        // Implementasi penuh butuh protokol printer & mungkin service backend / bridge lokal.
        setPrinterStatus({
          type: 'info',
          message:
            'Perintah test print dikirim (simulasi). Untuk cetak nyata, perlu implementasi komunikasi ESC/POS ke printer.',
        });
      }
    } finally {
      setIsTesting(false);
    }
  };

  const renderStatus = () => {
    if (!printerStatus) return null;

    const baseClass = 'mt-4 rounded-xl px-4 py-3 text-sm border flex items-center gap-2';
    const typeClass =
      printerStatus.type === 'success'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
        : printerStatus.type === 'error'
        ? 'bg-red-50 border-red-200 text-red-800'
        : 'bg-blue-50 border-blue-200 text-blue-800';

    const iconClass =
      printerStatus.type === 'success'
        ? 'ri-checkbox-circle-line'
        : printerStatus.type === 'error'
        ? 'ri-error-warning-line'
        : 'ri-information-line';

    return (
      <div className={`${baseClass} ${typeClass}`}>
        <i className={`${iconClass} text-lg`}></i>
        {printerStatus.message}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-gray-50 to-emerald-50/30 relative">
      {/* Static sidebar for desktop (2xl up - very large screens only) */}
      <div className="hidden 2xl:block fixed left-0 top-0 bottom-0 w-64 z-50">
        <Sidebar />
      </div>

      {/* Sidebar overlay for tablet (md, lg, xl - all tablets including landscape) */}
      {!sidebarCollapsed && (
        <div className="hidden md:block 2xl:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/30" onClick={() => setSidebarCollapsed(true)}></div>
          <div className="absolute left-0 top-0 bottom-0 w-[10.5rem] md:w-[13rem] lg:w-[15rem] xl:w-[17rem] bg-white shadow-xl z-50 overflow-y-auto">
            <Sidebar isOverlay={true} />
          </div>
        </div>
      )}

      {/* Show Sidebar Indicator for Tablet (md, lg, xl - all tablets including landscape, when collapsed) */}
      {sidebarCollapsed && (
        <button
          onClick={() => setSidebarCollapsed(false)}
          className="hidden md:flex 2xl:hidden fixed left-0 top-1/2 -translate-y-1/2 z-50 w-12 h-20 bg-white rounded-r-full items-center justify-center shadow-lg border border-gray-200 hover:bg-gray-50 transition-all duration-300 group"
          aria-label="Show sidebar"
        >
          <div className="flex items-center -space-x-3">
            <i 
              className="ri-arrow-right-s-line text-emerald-400 text-2xl group-hover:text-emerald-500 transition-colors" 
              style={{ 
                animation: 'arrowGlow 1.5s ease-in-out infinite',
                animationDelay: '0s'
              }}
            ></i>
            <i 
              className="ri-arrow-right-s-line text-emerald-400 text-2xl group-hover:text-emerald-500 transition-colors" 
              style={{ 
                animation: 'arrowGlow 1.5s ease-in-out infinite',
                animationDelay: '0.3s'
              }}
            ></i>
          </div>
        </button>
      )}
      
      {/* Mobile Sidebar Overlay */}
      {showSidebar && (
        <div className="md:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowSidebar(false)}></div>
          <div className="absolute left-0 top-0 bottom-0 w-64 bg-white z-50 overflow-y-auto">
            <Sidebar isOverlay={true} />
          </div>
        </div>
      )}

      {/* Show Sidebar Indicator for Mobile (when collapsed) */}
      {!showSidebar && (
        <button
          onClick={() => setShowSidebar(true)}
          className="md:hidden fixed left-0 top-1/2 -translate-y-1/2 z-50 w-12 h-20 bg-white rounded-r-full items-center justify-center shadow-lg border border-gray-200 hover:bg-gray-50 transition-all duration-300 group flex"
          aria-label="Show sidebar"
        >
          <div className="flex items-center -space-x-3">
            <i 
              className="ri-arrow-right-s-line text-emerald-400 text-2xl group-hover:text-emerald-500 transition-colors" 
              style={{ 
                animation: 'arrowGlow 1.5s ease-in-out infinite',
                animationDelay: '0s'
              }}
            ></i>
            <i 
              className="ri-arrow-right-s-line text-emerald-400 text-2xl group-hover:text-emerald-500 transition-colors" 
              style={{ 
                animation: 'arrowGlow 1.5s ease-in-out infinite',
                animationDelay: '0.3s'
              }}
            ></i>
          </div>
        </button>
      )}

      <div className="w-full px-4 md:px-6 lg:px-8 py-4 md:py-6 lg:py-8 2xl:pl-72 2xl:pr-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center shadow-lg">
              <i className="ri-settings-3-line text-white text-xl"></i>
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Pengaturan Struk &amp; Printer</h1>
              <p className="text-xs sm:text-sm text-gray-600 mt-1">Atur layout struk dan koneksi printer kasir Anda</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          {/* Pengaturan Struk */}
          <div className="bg-white rounded-3xl border border-gray-200/50 px-6 py-7 shadow-xl">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 flex items-center justify-center">
                <i className="ri-file-text-line text-white text-lg"></i>
              </div>
              <h2 className="text-xl font-bold text-gray-900">Pengaturan Struk</h2>
            </div>
            
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                  <i className="ri-store-2-line text-emerald-600"></i>
                  Nama Toko
                </label>
                <input
                  type="text"
                  value={receiptSettings.storeName}
                  onChange={(e) => setReceiptSettings({ ...receiptSettings, storeName: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                  <i className="ri-map-pin-2-line text-emerald-600"></i>
                  Alamat
                </label>
                <textarea
                  value={receiptSettings.address}
                  onChange={(e) => setReceiptSettings({ ...receiptSettings, address: e.target.value })}
                  rows={3}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all resize-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                  <i className="ri-phone-line text-emerald-600"></i>
                  No. Telepon
                </label>
                <input
                  type="tel"
                  value={receiptSettings.phone}
                  onChange={(e) => setReceiptSettings({ ...receiptSettings, phone: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                  <i className="ri-message-2-line text-emerald-600"></i>
                  Catatan Footer
                </label>
                <textarea
                  value={receiptSettings.footerNote}
                  onChange={(e) => setReceiptSettings({ ...receiptSettings, footerNote: e.target.value })}
                  rows={2}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                    <i className="ri-file-paper-line text-emerald-600"></i>
                    Ukuran Kertas
                  </label>
                  <select
                    value={receiptSettings.paperSize}
                    onChange={(e) =>
                      setReceiptSettings({
                        ...receiptSettings,
                        paperSize: e.target.value as PaperSize,
                      })
                    }
                    className="w-full px-4 py-3 pr-8 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all"
                  >
                    <option value="58mm">58mm</option>
                    <option value="80mm">80mm</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
                    <i className="ri-printer-line text-emerald-600"></i>
                    Nama Printer
                  </label>
                  <input
                    type="text"
                    value={receiptSettings.printer}
                    onChange={(e) => setReceiptSettings({ ...receiptSettings, printer: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all min-h-[44px]"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 bg-emerald-500 text-white rounded-xl text-sm font-semibold hover:bg-emerald-600 transition-all shadow-lg hover:shadow-xl active:scale-[0.98] min-h-[44px] touch-manipulation"
                >
                  <i className="ri-save-line"></i>
                  Simpan Pengaturan
                </button>
              </div>
            </form>
          </div>

          {/* Preview & Koneksi Printer */}
          <div className="space-y-6">
            {/* Preview Struk */}
            <div className="bg-white rounded-3xl border border-gray-200/50 px-6 py-7 shadow-xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-purple-600 flex items-center justify-center">
                  <i className="ri-eye-line text-white text-lg"></i>
                </div>
                <h2 className="text-xl font-bold text-gray-900">Preview Struk</h2>
              </div>
              
              <div className="bg-gradient-to-br from-gray-50 to-gray-100 rounded-2xl px-5 py-6 border-2 border-dashed border-gray-300">
                <div className="max-w-[210px] mx-auto bg-white px-5 py-6 font-mono text-[11px] leading-relaxed shadow-lg rounded-lg">
                  <div className="text-center mb-4 border-b border-gray-300 pb-4">
                    <div className="font-bold text-[12px] mb-1 tracking-wide uppercase">
                      {receiptSettings.storeName}
                    </div>
                    <div className="text-gray-600 leading-relaxed">{receiptSettings.address}</div>
                    <div className="text-gray-600">{receiptSettings.phone}</div>
                  </div>

                  <div className="mb-4 border-b border-gray-300 pb-4">
                    <div className="flex justify-between mb-1">
                      <span>TRX:</span>
                      <span>001234</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Tanggal:</span>
                      <span suppressHydrationWarning={true}>{new Date().toLocaleDateString()}</span>
                    </div>
                  </div>

                  <div className="mb-4 border-b border-gray-300 pb-4">
                    <div className="flex justify-between mb-2">
                      <span>Coca Cola 1.5L</span>
                      <span>12,000</span>
                    </div>
                    <div className="flex justify-between mb-2">
                      <span>Indomie Goreng x2</span>
                      <span>7,000</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Ultra Milk 1L</span>
                      <span>18,000</span>
                    </div>
                  </div>

                  <div className="mb-4 border-b border-gray-300 pb-4">
                    <div className="flex justify-between mb-1">
                      <span>Subtotal:</span>
                      <span>37,000</span>
                    </div>
                    <div className="flex justify-between mb-1">
                      <span>PPN (10%):</span>
                      <span>3,700</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>Total:</span>
                      <span>40,700</span>
                    </div>
                  </div>

                  <div className="text-center text-gray-600">
                    {receiptSettings.footerNote}
                  </div>
                </div>
              </div>
            </div>

            {/* Koneksi Printer */}
            <div className="bg-white rounded-3xl border border-gray-200/50 px-6 py-7 shadow-xl">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 flex items-center justify-center">
                    <i className="ri-printer-cloud-line text-white text-lg"></i>
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-gray-900">Koneksi Printer</h2>
                    <p className="text-xs text-gray-600 mt-0.5">
                      Pilih metode koneksi dan lakukan test print
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
                  {isTauriRuntime ? 'Desktop' : 'Web'}
                </span>
              </div>

              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-3">Tipe Koneksi</label>
                  <div className="grid grid-cols-4 gap-3">
                    <button
                      type="button"
                      onClick={() => setConnectionType('system')}
                      className={`px-4 py-3 rounded-xl border-2 text-sm font-semibold transition-all ${
                        connectionType === 'system'
                          ? 'bg-gradient-to-r from-emerald-50 to-emerald-100 border-emerald-500 text-emerald-700 shadow-md'
                          : 'bg-white border-gray-300 text-gray-700 hover:border-gray-400 hover:bg-gray-50'
                      }`}
                    >
                      <i className="ri-computer-line mr-2"></i>
                      Sistem
                    </button>
                    <button
                      type="button"
                      onClick={() => setConnectionType('usb')}
                      className={`px-4 py-3 rounded-xl border-2 text-sm font-semibold transition-all ${
                        connectionType === 'usb'
                          ? 'bg-gradient-to-r from-emerald-50 to-emerald-100 border-emerald-500 text-emerald-700 shadow-md'
                          : 'bg-white border-gray-300 text-gray-700 hover:border-gray-400 hover:bg-gray-50'
                      }`}
                    >
                      <i className="ri-usb-line mr-2"></i>
                      USB
                    </button>
                    <button
                      type="button"
                      onClick={() => setConnectionType('bluetooth')}
                      className={`px-4 py-3 rounded-xl border-2 text-sm font-semibold transition-all ${
                        connectionType === 'bluetooth'
                          ? 'bg-gradient-to-r from-emerald-50 to-emerald-100 border-emerald-500 text-emerald-700 shadow-md'
                          : 'bg-white border-gray-300 text-gray-700 hover:border-gray-400 hover:bg-gray-50'
                      }`}
                    >
                      <i className="ri-bluetooth-line mr-2"></i>
                      BT
                    </button>
                    <button
                      type="button"
                      onClick={() => setConnectionType('lan')}
                      className={`px-4 py-3 rounded-xl border-2 text-sm font-semibold transition-all ${
                        connectionType === 'lan'
                          ? 'bg-gradient-to-r from-emerald-50 to-emerald-100 border-emerald-500 text-emerald-700 shadow-md'
                          : 'bg-white border-gray-300 text-gray-700 hover:border-gray-400 hover:bg-gray-50'
                      }`}
                    >
                      <i className="ri-global-line mr-2"></i>
                      LAN
                    </button>
                  </div>
                </div>

                {/* Desktop extra fields */}
                {isTauriRuntime && (connectionType === 'usb' || connectionType === 'bluetooth') && (
                  <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-gray-800">
                        Pilih Serial Port ({connectionType.toUpperCase()})
                      </p>
                      <button
                        type="button"
                        onClick={refreshSerialPorts}
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                      >
                        Refresh
                      </button>
                    </div>
                    <select
                      value={selectedSerialPort}
                      onChange={(e) => setSelectedSerialPort(e.target.value)}
                      className="w-full px-4 py-3 pr-8 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all bg-white"
                    >
                      {serialPorts.length === 0 ? (
                        <option value="">(Tidak ada port terdeteksi)</option>
                      ) : (
                        serialPorts.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))
                      )}
                    </select>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Baud Rate</label>
                      <input
                        type="number"
                        value={baudRate}
                        onChange={(e) => setBaudRate(e.target.value)}
                        className="w-full px-4 py-3 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all bg-white"
                        placeholder="9600"
                      />
                      <p className="text-[11px] text-gray-600 mt-1">
                        Tip: mayoritas printer ESC/POS serial pakai 9600 atau 115200.
                      </p>
                    </div>
                  </div>
                )}

                {connectionType === 'lan' && (
                  <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 space-y-3">
                    <p className="text-sm font-semibold text-gray-800">Printer LAN (Raw TCP)</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="col-span-2">
                        <label className="block text-xs font-semibold text-gray-600 mb-1">IP / Host</label>
                        <input
                          type="text"
                          value={lanHost}
                          onChange={(e) => setLanHost(e.target.value)}
                          className="w-full px-4 py-3 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all bg-white"
                          placeholder="192.168.1.50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Port</label>
                        <input
                          type="number"
                          value={lanPort}
                          onChange={(e) => setLanPort(e.target.value)}
                          className="w-full px-4 py-3 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all bg-white"
                          placeholder="9100"
                        />
                      </div>
                      <div className="flex items-end">
                        <p className="text-[11px] text-gray-600">
                          Default umum: <span className="font-mono">9100</span>
                        </p>
                      </div>
                    </div>
                    {!isTauriRuntime && (
                      <p className="text-[11px] text-amber-700">
                        Mode LAN butuh desktop app (Tauri). Browser tidak bisa kirim TCP raw ke printer.
                      </p>
                    )}
                  </div>
                )}

                {/* Auto print toggle */}
                <div className="bg-white border border-gray-200 rounded-2xl p-4">
                  <label className="flex items-center justify-between cursor-pointer select-none">
                    <div>
                      <p className="text-sm font-semibold text-gray-800">Auto Print</p>
                      <p className="text-[11px] text-gray-600 mt-0.5">
                        Jika ON, setelah transaksi sukses struk otomatis dicetak.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoPrint}
                      onChange={(e) => setAutoPrint(e.target.checked)}
                      className="w-5 h-5 rounded border-gray-300 text-emerald-600 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleConnectPrinter}
                    disabled={isConnecting}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3.5 bg-emerald-500 text-white rounded-xl text-sm font-semibold hover:bg-emerald-600 disabled:opacity-60 disabled:cursor-not-allowed transition-all shadow-lg hover:shadow-xl active:scale-[0.98] min-h-[44px] touch-manipulation"
                  >
                    {isConnecting ? (
                      <>
                        <i className="ri-loader-4-line animate-spin"></i>
                        Menghubungkan...
                      </>
                    ) : (
                      <>
                        <i className="ri-plug-line"></i>
                        Connect Printer
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestPrint}
                    disabled={isTesting}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3.5 bg-gradient-to-r from-gray-700 to-gray-800 text-white rounded-xl text-sm font-semibold hover:from-gray-800 hover:to-gray-900 disabled:opacity-60 disabled:cursor-not-allowed transition-all shadow-lg hover:shadow-xl active:scale-[0.98] min-h-[44px] touch-manipulation"
                  >
                    {isTesting ? (
                      <>
                        <i className="ri-loader-4-line animate-spin"></i>
                        Testing...
                      </>
                    ) : (
                      <>
                        <i className="ri-printer-line"></i>
                        Test Print
                      </>
                    )}
                  </button>
                </div>

                <div className="pt-2 border-t border-dashed border-gray-200">
                  <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
                    <i className="ri-information-line text-blue-600 text-lg mt-0.5"></i>
                    <p className="text-[11px] text-blue-700 leading-relaxed">
                      {isTauriRuntime ? (
                        'Di Desktop (Tauri), USB/BT menggunakan serial port (COM / /dev/tty*) dan LAN menggunakan TCP raw. Pastikan printer Anda mendukung ESC/POS.'
                      ) : (
                        <>
                          Untuk USB/Bluetooth, gunakan Google Chrome dan akses aplikasi melalui HTTPS atau{' '}
                          <span className="font-mono bg-blue-100 px-1.5 py-0.5 rounded">http://localhost</span>
                          {' '}agar izin perangkat bisa berfungsi.
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {renderStatus()}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
