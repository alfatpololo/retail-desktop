'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AddToCartModal from '@/components/AddToCartModal';
import Sidebar from '@/components/Sidebar';
import { API_BASE_URL } from '@/utils/api';
import { usePrinter } from '@/components/PrinterProvider';
import { isTauriRuntime } from '@/utils/tauri';
import { printReceiptNative } from '@/utils/printerNative';
import { loadReceiptSettings } from '@/utils/receiptSettings';
import {
  shouldShowBukaKasir,
  bukaKasirApi,
  fetchTutupKasirData,
  getStatusUangBukakasir,
  TutupKasirData,
} from '@/utils/cashierSession';

interface Product {
  id: string;
  name: string;
  price: number;
  originalPrice: number;
  image: string;
  category: string;
  unit: string;
  placeholderText?: string;
  isCustom?: boolean;
  stock: number;
}

interface CurrentCashier {
  id: string;
  name: string;
  initials: string;
  level: string;
}

interface CartItem extends Product {
  quantity: number;
  subtotal: number;
  negotiatedPrice?: number;
  note?: string;
}

interface ApiProductCategory {
  id: number;
  nama: string;
}

interface ApiProduct {
  id: number;
  stall_id: number;
  product_category_id: number;
  product_sub_category_id?: number;
  sku: string;
  barcode: string;
  nama: string;
  deskripsi: string;
  satuan: string | null;
  gambar: string;
  gambar_url: string;
  harga: number;
  harga_modal: number;
  stok: number;
  stok_minimum: number;
  akses_custom: boolean;
  aktif: boolean;
  urutan: number;
  tipe_produk: string;
  tampil: number;
  created_at: string;
  updated_at: string;
  stall_nama: string;
  product_category?: ApiProductCategory;
}

interface ApiProductsResponse {
  success: boolean;
  message: string;
  data: {
    data: ApiProduct[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
  };
}

interface ApiCategory {
  id: number;
  stall_id: number;
  nama: string;
  deskripsi: string;
  gambar: string | null;
  gambar_url?: string;
  urutan: number;
  status: number;
  product_count: number;
  created_at: string;
  updated_at: string;
}

interface ApiProductCategoriesResponse {
  success: boolean;
  message: string;
  data: {
    data: ApiCategory[];
    total: number;
    page: number;
    limit: number;
    total_pages: number;
  };
}

interface PosCategory {
  id: string;
  name: string;
}

export default function POSPage() {
  const router = useRouter();
  const printer = usePrinter();
  const [isChecking, setIsChecking] = useState(true);
  // State buka/tutup kasir
  const [showBukaKasirModal, setShowBukaKasirModal] = useState(false);
  const [saldoAwalInput, setSaldoAwalInput] = useState('');
  const [catatanBuka, setCatatanBuka] = useState('');
  const [loadingKasir, setLoadingKasir] = useState(false);
  const [showRingkasanTutup, setShowRingkasanTutup] = useState(false);
  const [tutupKasirData, setTutupKasirData] = useState<TutupKasirData | null>(null);
  
  useEffect(() => {
    // Cek apakah user sudah login dan PIN sudah diverifikasi
    const currentUserStr = localStorage.getItem('currentUser');
    
    if (!currentUserStr) {
      router.push('/login');
      return;
    }

    try {
      const currentUser = JSON.parse(currentUserStr);
      
      if (!currentUser.loggedIn) {
        router.push('/login');
        return;
      }

      if (!currentUser.pinVerified) {
        router.push('/pin');
        return;
      }
      
      const name: string = currentUser.name || 'Kasir';
      const level: string = currentUser.level || 'Kasir';
      const words = name.trim().split(/\s+/);
      const initials =
        words.length >= 2
          ? `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase()
          : name.slice(0, 2).toUpperCase();

      setSelectedCashier({
        id: String(currentUser.id ?? currentUser.user_id ?? '1'),
        name,
        initials,
        level,
      });

      setIsChecking(false);
    } catch (error) {
      console.error('Error checking auth:', error);
      router.push('/login');
    }
  }, [router]);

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

  // Setelah cek login & PIN selesai, cek status buka/tutup kasir
  useEffect(() => {
    if (isChecking) return;

    const initKasir = async () => {
      try {
        const { needOpen, needClose } = await shouldShowBukaKasir();

        // Jika perlu tutup dulu (karena lewat hari), ambil ringkasan dan tampilkan
        if (needClose) {
          try {
            const data = await fetchTutupKasirData();
            if (data) {
              setTutupKasirData(data);
              setShowRingkasanTutup(true);
              return;
            }
          } catch (e) {
            console.error('Gagal mengambil ringkasan tutup kasir:', e);
          }
        }

        // Jika belum ada bukakas aktif, cek status_uang_bukakasir
        if (needOpen) {
          const status = getStatusUangBukakasir(); // 1 = auto, selain itu wajib popup
          if (status === 1) {
            try {
              setLoadingKasir(true);
              // Auto buka kasir dengan saldo 0 dan catatan default
              await bukaKasirApi({
                saldoAwal: 0,
                catatan: 'Auto buka kasir',
                permanen: true,
              });
            } catch (e) {
              console.error('Gagal auto buka kasir:', e);
              // Kalau auto gagal, fallback ke popup manual
              setShowBukaKasirModal(true);
            } finally {
              setLoadingKasir(false);
            }
          } else {
            // status_uang_bukakasir != 1 -> wajib popup buka kasir
            setShowBukaKasirModal(true);
          }
        }
      } catch (e) {
        console.error('Gagal cek status kasir:', e);
      }
    };

    void initKasir();
  }, [isChecking]);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showPayModal, setShowPayModal] = useState(false);
  const [payMethod, setPayMethod] = useState<'cash' | 'digital' | 'qris'>('cash');
  const [digitalMethod, setDigitalMethod] = useState('OVO');
  const [paidAmount, setPaidAmount] = useState<string>('0');
  const [isDebt, setIsDebt] = useState(false);
  const [manualCustomerName, setManualCustomerName] = useState('');
  const [manualCustomerPhone, setManualCustomerPhone] = useState('');
  const [showCart, setShowCart] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false); // mobile (< md)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true); // tablet (md, lg, xl, but not 2xl)
  const [showCashierDropdown, setShowCashierDropdown] = useState(false);
  const [selectedCashier, setSelectedCashier] = useState<CurrentCashier | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [transactionData, setTransactionData] = useState<{
    id: string;
    total: number;
    paid: number;
    change: number;
    paymentMethod?: string;
    customerName?: string;
    isDebt?: boolean;
    items?: {
      name: string;
      qty: number;
      price: number;
      total: number;
    }[];
  } | null>(null);
  const [categories, setCategories] = useState<PosCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [errorProducts, setErrorProducts] = useState<string | null>(null);
  const [errorCategories, setErrorCategories] = useState<string | null>(null);
  const [processingTransaction, setProcessingTransaction] = useState(false);
  const [transactionError, setTransactionError] = useState<string | null>(null);

  const getPlaceholderText = (name: string): string => {
    const trimmed = name.trim();
    if (!trimmed) return 'PR';
    const words = trimmed.split(/\s+/);
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
    const first = words[0][0] || '';
    const second = words[1][0] || '';
    return `${first}${second}`.toUpperCase();
  };
  
  const fetchCategories = async () => {
    try {
      setLoadingCategories(true);
      setErrorCategories(null);

      const jwtPin = typeof window !== 'undefined' ? localStorage.getItem('jwt_pin') : null;
      if (!jwtPin) {
        throw new Error('JWT PIN tidak ditemukan. Silakan login PIN terlebih dahulu.');
      }

      const response = await fetch(
        `${API_BASE_URL}/master/product-categories?page=1&limit=100`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${jwtPin}`,
          },
        }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `HTTP error! status: ${response.status}`);
      }

      const json: ApiProductCategoriesResponse = await response.json();

      const mapped: PosCategory[] = [
    { id: 'all', name: 'All Product' },
        ...json.data.data.map((item) => ({
          id: String(item.id),
          name: item.nama,
        })),
      ];

      setCategories(mapped);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat kategori produk';
      setErrorCategories(message);
    } finally {
      setLoadingCategories(false);
    }
  };

  const fetchProducts = async (search?: string) => {
    try {
      setLoadingProducts(true);
      setErrorProducts(null);

      const jwtPin = typeof window !== 'undefined' ? localStorage.getItem('jwt_pin') : null;
      if (!jwtPin) {
        throw new Error('JWT PIN tidak ditemukan. Silakan login PIN terlebih dahulu.');
      }

      let url = `${API_BASE_URL}/master/products?page=1&limit=100`;
      if (search && search.trim() !== '') {
        url += `&search=${encodeURIComponent(search.trim())}`;
      }

      const response = await fetch(
        url,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${jwtPin}`,
          },
        }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `HTTP error! status: ${response.status}`);
      }

      const json: ApiProductsResponse = await response.json();

      const mapped: Product[] = json.data.data.map((item) => ({
        id: String(item.id),
        name: item.nama,
        price: item.harga,
        originalPrice: item.harga_modal || item.harga,
        image: item.gambar_url || '',
        placeholderText: getPlaceholderText(item.nama),
        category: item.product_category?.nama || '-',
        unit: `Sisa ${item.stok}`,
        isCustom: item.akses_custom,
        stock: item.stok,
      }));

      setProducts(mapped);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat produk';
      setErrorProducts(message);
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    fetchCategories();
    fetchProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handler = setTimeout(() => {
      fetchProducts(searchQuery);
    }, 400);

    return () => clearTimeout(handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  const handleProductClick = (product: Product) => {
    if (product.stock <= 0) {
      return;
    }

    if (product.isCustom) {
    setSelectedProduct(product);
    setShowAddModal(true);
    } else {
      const directItem = {
        productId: product.id,
        name: product.name,
        unit: 'pcs',
        quantity: 1,
        price: product.price,
      };
      handleAddToCart(directItem);
    }
  };

  const handleAddToCart = (item: {
    productId: string;
    name: string;
    unit: string;
    quantity: number;
    price: number;
    negotiatedPrice?: number;
    note?: string;
  }) => {
    const productData = products.find((p) => p.id === item.productId) || selectedProduct;
    const priceToUse = item.negotiatedPrice ?? item.price;

    const maxStock = productData?.stock ?? Infinity;
    const existingItem = cartItems.find((c) => c.id === item.productId);
    const currentQty = existingItem ? existingItem.quantity : 0;
    const requestedQty = Math.min(item.quantity, Math.max(0, maxStock - currentQty));

    if (requestedQty <= 0) {
      // stok habis atau sudah mencapai batas stok
      return;
    }

    const newItem = {
      id: item.productId,
      name: item.name,
      unit: item.unit,
      quantity: requestedQty,
      price: priceToUse,
      originalPrice: productData?.originalPrice ?? item.price,
      image: productData?.image ?? '',
      category: productData?.category ?? '',
      stock: maxStock,
      negotiatedPrice: item.negotiatedPrice,
      note: item.note,
      subtotal: priceToUse * requestedQty,
    };

    if (existingItem) {
      setCartItems(
        cartItems.map((c) =>
          c.id === newItem.id
            ? {
                ...c,
                quantity: c.quantity + newItem.quantity,
                subtotal: (c.quantity + newItem.quantity) * c.price,
                note: newItem.note ?? c.note,
              }
            : c
        )
      );
    } else {
      setCartItems([...cartItems, newItem]);
    }

    setShowAddModal(false);
  };

  const updateQuantity = (id: string, delta: number) => {
    setCartItems(
      cartItems
        .map(item => {
          if (item.id === id) {
            const maxStock = item.stock ?? Infinity;
            const nextQty = Math.min(Math.max(1, item.quantity + delta), maxStock);
            return { ...item, quantity: nextQty, subtotal: nextQty * item.price };
          }
          return item;
        })
        .filter(item => item.quantity > 0)
    );
  };

  const setQuantityValue = (id: string, value: number) => {
    const raw = value || 1;
    setCartItems(
      cartItems.map(item => {
        if (item.id === id) {
          const maxStock = item.stock ?? Infinity;
          const qty = Math.min(Math.max(1, raw), maxStock);
          return { ...item, quantity: qty, subtotal: qty * item.price };
        }
        return item;
      })
    );
  };

  const removeItem = (id: string) => {
    setCartItems(cartItems.filter(item => item.id !== id));
  };

  const clearAll = () => {
    setCartItems([]);
  };

  const saveToLocalList = <T,>(key: string, item: T) => {
    try {
      const stored = localStorage.getItem(key);
      const arr = stored ? (JSON.parse(stored) as T[]) : [];
      const next = Array.isArray(arr) ? [...arr, item] : [item];
      localStorage.setItem(key, JSON.stringify(next));
    } catch (err) {
      console.error('Failed to persist data', err);
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(value);
  };

  const formatCurrencyInput = (value: number | string): string => {
    const num = typeof value === 'string' ? parseCurrencyInput(value) : value;
    return new Intl.NumberFormat('id-ID').format(num);
  };

  const parseCurrencyInput = (value: string): number => {
    // Hapus semua karakter non-digit
    const cleaned = value.replace(/[^\d]/g, '');
    return cleaned ? parseInt(cleaned, 10) : 0;
  };

  const handleProcessPayment = async () => {
    try {
      setProcessingTransaction(true);
      setTransactionError(null);

      // Validasi jika piutang, nama pelanggan wajib
      if (isDebt && !manualCustomerName.trim()) {
        setTransactionError('Nama pelanggan wajib diisi untuk transaksi piutang');
        setProcessingTransaction(false);
        return;
      }

      // Validasi jika cash dan tidak piutang, jumlah bayar harus >= total
      const parsedPaidAmount = parseCurrencyInput(paidAmount);
      if (!isDebt && payMethod === 'cash' && parsedPaidAmount < total) {
        setTransactionError('Jumlah bayar kurang dari total');
        setProcessingTransaction(false);
        return;
      }

      const jwtPin = typeof window !== 'undefined' ? localStorage.getItem('jwt_pin') : null;
      if (!jwtPin) {
        throw new Error('JWT PIN tidak ditemukan. Silakan login PIN terlebih dahulu.');
      }

      const currentUserStr = typeof window !== 'undefined' ? localStorage.getItem('currentUser') : null;
      const currentUser = currentUserStr ? JSON.parse(currentUserStr) : null;

      if (!currentUser) {
        throw new Error('Data user tidak ditemukan. Silakan login ulang.');
      }

      // Mapping payment method ke transaction_method_id
      // cash = 1, digital = 2, qris = 3 (sesuaikan dengan API Anda)
      const methodLabel = payMethod === 'digital' ? digitalMethod : payMethod;
      let transactionMethodId = 1; // default cash
      if (payMethod === 'cash') {
        transactionMethodId = 1;
      } else if (payMethod === 'digital') {
        transactionMethodId = 2;
      } else if (payMethod === 'qris') {
        transactionMethodId = 3;
      }
      const finalPaidAmount = payMethod === 'cash' ? parsedPaidAmount : total;
      const customerName = manualCustomerName.trim() || 'Tidak ada nama pelanggan';
      const finalChange = isDebt ? 0 : Math.max(0, finalPaidAmount - total);

      // Siapkan payload sesuai format API
      const payload = {
        bukakas_id: 1, // Default, sesuaikan jika ada API untuk mendapatkan bukakas aktif
        nama_customer: customerName,
        no_tlpn: manualCustomerPhone || '',
        transaction_method_id: transactionMethodId,
        user_id_tenant: currentUser.id,
        nomor_meja: '',
        tipe: 'dine_in', // atau 'take_away', sesuaikan dengan kebutuhan
        status: '',
        dibayar: true,
        pembayaran_melalui: 'cashier',
        // Untuk sementara, matikan diskon, pajak, dan biaya lainnya (semua 0)
        diskon: 0,
        pajak: 0,
        biaya_lainnya: 0,
        nominal_bayar: finalPaidAmount,
        catatan: '',
        nama_pelanggan: customerName,
        piutang: isDebt,
        details: cartItems.map((item) => {
          const hargaJual = item.negotiatedPrice || item.price;
          const subtotalCalc = hargaJual * item.quantity;
          const keuntungan = (hargaJual - (item.originalPrice || hargaJual)) * item.quantity;

          return {
            product_id: Number(item.id),
            nama_produk: item.name,
            nama_varian: '',
            qty: item.quantity,
            qty_awal: 0,
            stok_sebelum_transaksi: item.stock || 0,
            harga_modal: item.originalPrice || hargaJual,
            harga_jual: hargaJual,
            diskon: 0,
            subtotal: subtotalCalc,
            keuntungan: keuntungan > 0 ? keuntungan : 0,
            aktif: true,
          };
        }),
      };

      // Panggil API insert transaksi
      const response = await fetch(`${API_BASE_URL}/transactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwtPin}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `HTTP error! status: ${response.status}`);
      }

      const json = await response.json();

      // Set transaction data untuk modal sukses
      const transactionId = json.data?.nomor_transaksi || json.data?.id || `TRX${Date.now()}`;
    setTransactionData({
      id: transactionId,
      total,
      paid: finalPaidAmount,
      change: finalChange,
      paymentMethod: methodLabel,
      customerName,
      isDebt,
      items: cartItems.map((c) => ({
        name: c.name,
        qty: c.quantity,
        price: c.negotiatedPrice ?? c.price,
        total: c.subtotal,
      })),
    });

    // Close payment modal and show success modal
    setShowPayModal(false);
    setShowSuccessModal(true);

      // Reset form
      setCartItems([]);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memproses transaksi';
      setTransactionError(message);
      console.error('Transaction error:', err);
    } finally {
      setProcessingTransaction(false);
    }
  };

  const handleCloseSuccessModal = async () => {
    // Cek auto_print, jika 1 maka auto print dulu
    const autoPrint = typeof window !== 'undefined' 
      ? localStorage.getItem('auto_print') || '0'
      : '0';
    
    if (autoPrint === '1') {
      await handlePrintReceipt();
    }

    setShowSuccessModal(false);
    setCartItems([]);
    setShowCart(false);
    setIsDebt(false);
    setManualCustomerName('');
    setManualCustomerPhone('');
    setPaidAmount('0');
    setDigitalMethod('OVO');
    setPayMethod('cash');
    setTransactionData(null);
    setTransactionError(null);

    // Refresh section1 (Products Section) saja untuk update stok
    // Section2 (Cart Sidebar) tidak perlu di-refresh karena sudah di-reset dengan setCartItems([])
    await fetchProducts(searchQuery);
  };

  const handlePrintReceipt = async () => {
    try {
      const tauri = isTauriRuntime();
      const receiptSettings = loadReceiptSettings();

      // Prefer native ESC/POS printing in desktop app when connected to non-system printer.
      if (
        tauri &&
        printer?.isConnected &&
        printer.type !== 'system' &&
        (printer.type === 'usb' || printer.type === 'bluetooth' || printer.type === 'lan')
      ) {
        const trxId = transactionData?.id ?? `TRX${Date.now()}`;
        const date = new Date().toLocaleString('id-ID');
        const items = transactionData?.items ?? [];

        const totals = {
          subtotal: transactionData?.total ?? total,
          grandTotal: transactionData?.total ?? total,
          paid: transactionData?.paid ?? parsedPaidAmount,
          change: transactionData?.isDebt ? 0 : transactionData?.change ?? change,
          paymentMethod:
            transactionData?.paymentMethod ??
            (payMethod === 'cash' ? 'Tunai' : payMethod === 'qris' ? 'QRIS' : digitalMethod),
        };

        await printReceiptNative({
          connection: printer as any,
          paperSize: receiptSettings.paperSize,
          header: {
            storeName: receiptSettings.storeName,
            address: receiptSettings.address,
            phone: receiptSettings.phone,
            footerNote: receiptSettings.footerNote,
          },
          trxId,
          date,
          items,
          totals,
        });

        return;
      }

      // Fallback: system printing (dialog)
      window.print();
    } catch (err) {
      console.error('Print error:', err);
      try {
        window.print();
      } catch {
        // ignore
      }
    }
  };

  const subtotal = cartItems.reduce((sum, item) => sum + item.subtotal, 0);
  // Untuk sementara, diskon dan pajak tidak digunakan di POS, set ke 0
  const discount = 0;
  const tax = 0;
  const total = subtotal;
  const parsedPaidAmount = parseCurrencyInput(paidAmount);
  const change = Math.max(0, parsedPaidAmount - total);

  const filteredProducts = products.filter((product) => {
    const matchCategory =
      selectedCategory === 'all' || product.category.toLowerCase() === selectedCategory.toLowerCase();
    const matchSearch =
      !searchQuery ||
      product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      product.category.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCategory && matchSearch;
  });

  // Show loading while checking authentication
  if (isChecking) {
    return (
      <div className="flex h-screen bg-gray-50 items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mb-4"></div>
          <p className="text-gray-600">Memuat...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-gray-50 relative">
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

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden md:ml-0 2xl:ml-64">
        {/* Mobile Header */}
        <div className="md:hidden bg-white border-b px-4 py-3 flex items-center gap-3">
          <div className="flex-1 relative">
            <input
              type="text"
              placeholder="Scan barcode"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-3 pr-10 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              <i className="ri-barcode-line text-lg text-gray-400"></i>
            </div>
            {searchQuery && filteredProducts.filter(p => p.stock > 0).length > 0 && (
              <div className="absolute z-30 mt-1 left-0 right-0 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                {filteredProducts.filter(p => p.stock > 0).slice(0, 8).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      handleProductClick(p);
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-gray-700 hover:bg-emerald-50 cursor-pointer flex items-center gap-2"
                  >
                    <div className="w-8 h-8 rounded-md overflow-hidden bg-gray-50 flex-shrink-0">
                      {p.image ? (
                        <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-gray-500">
                          {p.placeholderText}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="truncate font-medium">{p.name}</p>
                      <p className="text-[10px] text-gray-500">Stok: {p.stock}</p>
                    </div>
                    <span className="text-[10px] text-gray-600 font-semibold whitespace-nowrap">
                      Rp {p.price.toLocaleString()}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={() => setShowCart(!showCart)}
            className="relative w-10 h-10 flex items-center justify-center rounded-lg hover:bg-gray-100"
          >
            <i className="ri-shopping-cart-2-line text-xl text-gray-700"></i>
            {cartItems.length > 0 && (
              <span className="absolute -top-1 -right-1 w-5 h-5 bg-emerald-500 text-white text-xs font-bold rounded-full flex items-center justify-center">
                {cartItems.length}
              </span>
            )}
          </button>
        </div>

        {/* Tablet & Desktop Header */}
        <div className="hidden md:block bg-white border-b px-3 md:px-4 lg:px-6 py-2.5 md:py-3 lg:py-4">
          <div className="flex items-center gap-2 md:gap-3">
            <div className="flex-1 relative">
              <input
                type="text"
                placeholder="Klik disini lalu scan barcode"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-3 md:pl-4 pr-10 md:pr-12 py-2 md:py-2.5 lg:py-3 border border-gray-300 rounded-lg text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="absolute right-2.5 md:right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 md:gap-2">
                <i className="ri-barcode-line text-lg md:text-xl text-gray-400"></i>
                <i className="ri-search-line text-lg md:text-xl text-gray-400"></i>
              </div>
              {searchQuery && filteredProducts.filter(p => p.stock > 0).length > 0 && (
                <div className="absolute z-30 mt-1 left-0 right-0 bg-white border border-gray-200 rounded-lg shadow-lg max-h-72 overflow-y-auto">
                  {filteredProducts.filter(p => p.stock > 0).slice(0, 10).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        handleProductClick(p);
                      }}
                      className="w-full px-3 md:px-4 py-2 text-left text-[11px] md:text-xs text-gray-700 hover:bg-emerald-50 cursor-pointer flex items-center gap-2"
                    >
                      <div className="w-8 h-8 rounded-md overflow-hidden bg-gray-50 flex-shrink-0">
                        {p.image ? (
                          <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-gray-500">
                            {p.placeholderText}
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="truncate font-medium">{p.name}</p>
                        <p className="text-[10px] text-gray-500">Stok: {p.stock}</p>
                      </div>
                      <span className="text-[10px] md:text-[11px] text-gray-600 font-semibold whitespace-nowrap">
                        Rp {p.price.toLocaleString()}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className={`hidden lg:flex items-center gap-1.5 px-3 py-2 rounded-lg border ${
                printer.isConnected 
                  ? 'border-gray-200 bg-gray-50' 
                  : 'border-red-600 bg-red-50'
              }`}>
                <span
                  className={`w-2 h-2 rounded-full ${
                    printer.isConnected ? 'bg-emerald-500' : 'bg-red-600'
                  }`}
                ></span>
                <span className={`text-[11px] font-medium ${
                  printer.isConnected 
                    ? 'text-gray-700' 
                    : 'text-red-700'
                }`}>
                  {printer.isConnected
                    ? `Printer: ${printer.deviceName || 'Terhubung'}`
                    : 'Printer belum terhubung'}
                </span>
              </div>
              <button className="w-10 h-10 md:w-11 md:h-11 lg:w-12 lg:h-12 flex items-center justify-center bg-white border border-gray-300 rounded-lg hover:bg-gray-50">
                <i className="ri-camera-line text-lg md:text-xl text-gray-700"></i>
              </button>
            </div>
          </div>
        </div>

        {/* Products Section */}
        <div className="flex-1 overflow-y-auto px-3 md:px-3 lg:px-6 py-3 md:py-3.25 lg:py-6 pb-20 md:pb-5 space-y-3 md:space-y-3.25 lg:space-y-6">
          {/* Category Card */}
          <div className="bg-white rounded-xl md:rounded-2xl border border-gray-200 p-3 md:p-2.75 lg:p-6">
            <div className="flex items-center justify-between mb-3 md:mb-3.5 lg:mb-4">
            <h2 className="text-sm md:text-sm lg:text-lg font-semibold text-gray-900">Choose Category</h2>
              <button className="w-7 h-7 md:w-7 md:h-7 flex items-center justify-center hover:bg-gray-100 rounded md:block hidden">
                <i className="ri-more-fill text-lg md:text-lg text-gray-600"></i>
              </button>
            </div>

            <div className="flex gap-2 md:gap-2.5 lg:gap-3 overflow-x-auto pb-2 scrollbar-hide">
              {loadingCategories && (
                <span className="text-xs text-gray-500">Memuat kategori...</span>
              )}
              {errorCategories && !loadingCategories && (
                <span className="text-xs text-red-500">{errorCategories}</span>
              )}
              {!loadingCategories && !errorCategories && categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id === 'all' ? 'all' : cat.name)}
                  title={cat.name}
                  className={`flex items-center justify-center min-w-[85px] md:min-w-[95px] lg:min-w-[110px] px-2.5 md:px-3 lg:px-4 py-2 md:py-2 lg:py-3 rounded-lg md:rounded-xl text-xs md:text-sm font-medium transition-all whitespace-nowrap ${
                    (cat.id === 'all' && selectedCategory === 'all') || selectedCategory === cat.name
                      ? 'bg-emerald-500 text-white shadow-lg'
                      : 'bg-gray-50 text-gray-700 hover:bg-gray-100 border border-gray-200'
                  }`}
                >
                  <span className="max-w-[90px] md:max-w-[110px] lg:max-w-[140px] truncate">
                  {cat.name}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Products Card */}
          <div className="bg-white rounded-xl md:rounded-2xl border border-gray-200 p-3 md:p-4 lg:p-6">
            <div className="flex items-center justify-between mb-3 md:mb-3.5 lg:mb-4">
              <h3 className="text-xs md:text-xs lg:text-base font-semibold text-gray-900">Product</h3>
              <button className="text-xs md:text-xs text-gray-600 hover:text-gray-900">Sort by A-Z</button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-2.25 lg:gap-4">
            {loadingProducts && (
              <div className="col-span-2 text-center text-gray-500 text-sm py-4">
                Memuat produk...
              </div>
            )}
            {errorProducts && !loadingProducts && (
              <div className="col-span-2 text-center text-red-500 text-sm py-4">
                {errorProducts}
              </div>
            )}
            {!loadingProducts && !errorProducts && filteredProducts.length === 0 && (
              <div className="col-span-2 text-center text-gray-500 text-sm py-4">
                Tidak ada produk.
              </div>
            )}
            {!loadingProducts && !errorProducts && filteredProducts.map((product) => (
              <button
                key={product.id}
                onClick={() => handleProductClick(product)}
                disabled={product.stock <= 0}
                className={`bg-white rounded-xl md:rounded-2xl border border-gray-200 overflow-hidden transition-all duration-300 text-left active:scale-[0.98] group ${
                  product.stock > 0
                    ? 'hover:shadow-xl hover:border-emerald-300 cursor-pointer'
                    : 'opacity-60 cursor-not-allowed'
                }`}
              >
                <div className="flex gap-3 md:gap-2.25 lg:gap-4 p-3 md:p-2.75 lg:p-4">
                  <div className="relative flex-shrink-0">
                    <div className="w-24 h-24 md:w-18 md:h-18 lg:w-28 lg:h-28 rounded-lg md:rounded-xl bg-gray-50 overflow-hidden flex items-center justify-center">
                      {product.image ? (
                      <img 
                        src={product.image} 
                        alt={product.name} 
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" 
                      />
                      ) : (
                        <span className="text-sm md:text-base lg:text-lg font-bold text-gray-600">
                          {product.placeholderText}
                        </span>
                      )}
                    </div>
                    <div className="absolute -top-1 -right-1">
                      <span
                        className={`px-1.5 md:px-2 py-0.5 text-[9px] md:text-[9.5px] lg:text-[10px] font-bold rounded-full shadow-md ${
                          product.stock > 0
                            ? 'bg-emerald-500 text-white'
                            : 'bg-gray-300 text-gray-700'
                        }`}
                      >
                        {product.stock > 0 ? product.unit : 'Habis'}
                      </span>
                    </div>
                  </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
                    <div>
                      <h4 className="font-bold text-gray-900 mb-1.1 md:mb-0.6 lg:mb-2 text-sm md:text-[11px] lg:text-base line-clamp-2 group-hover:text-emerald-600 transition-colors">
                        {product.name}
                      </h4>
                      <div className="flex items-baseline gap-2 md:gap-1 lg:gap-2 mb-1.1 md:mb-0.9 lg:mb-2">
                        <p className="text-base md:text-[10px] lg:text-xl font-bold text-gray-900">Rp {product.price.toLocaleString()}</p>
                        <p className="text-[10px] md:text-[8px] lg:text-xs text-gray-400 line-through">Rp {product.originalPrice.toLocaleString()}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 md:gap-1.5">
                      {product.stock > 0 ? (
                        <>
                          <span className="w-1.5 h-1.5 md:w-2 md:h-2 bg-green-500 rounded-full animate-pulse"></span>
                          <span className="text-[10px] md:text-[11px] lg:text-xs text-gray-500 font-medium">
                            Stok {product.stock}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="w-1.5 h-1.5 md:w-2 md:h-2 bg-red-500 rounded-full"></span>
                          <span className="text-[10px] md:text-[11px] lg:text-xs text-red-500 font-medium">
                            Stok habis
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tablet & Desktop Cart Sidebar */}
      <div className="hidden md:flex w-[190px] lg:w-[320px] bg-white border-l flex-col">
        <div className="p-2 md:p-2.5 lg:p-4 border-b">
          <div className="flex items-center justify-between mb-1.5 md:mb-2.5 lg:mb-3.5">
            <h2 className="text-[11px] md:text-sm lg:text-xl font-bold text-gray-900">Bills</h2>
          </div>
          
          <div className="relative">
            {selectedCashier && (
            <button
              onClick={() => setShowCashierDropdown(!showCashierDropdown)}
              className="w-full flex items-center gap-2 md:gap-2.5 lg:gap-3 p-2 md:p-2.5 lg:p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <div className="w-8 h-8 md:w-9 md:h-9 lg:w-10 lg:h-10 bg-emerald-500 rounded-full flex items-center justify-center text-white text-xs md:text-sm lg:text-base font-semibold flex-shrink-0">
                {selectedCashier.initials}
              </div>
              <div className="flex-1 text-left">
                <p className="font-semibold text-gray-900 text-[10px] md:text-xs lg:text-sm">{selectedCashier.name}</p>
                  <p className="text-[9px] md:text-[10px] lg:text-xs text-gray-500">{selectedCashier.level}</p>
              </div>
              <i className={`ri-arrow-down-s-line text-sm md:text-base lg:text-lg text-gray-600 transition-transform ${showCashierDropdown ? 'rotate-180' : ''}`}></i>
            </button>
            )}

            {showCashierDropdown && selectedCashier && (
              <div className="absolute top-full left-0 right-0 mt-1.5 md:mt-2 bg-white border-2 border-gray-200 rounded-lg md:rounded-xl shadow-xl z-20">
                <div className="w-full flex items-center gap-2 md:gap-2.5 lg:gap-3 px-2.5 md:px-3 lg:px-4 py-2 md:py-2.5 lg:py-3">
                    <div className="w-8 h-8 md:w-9 md:h-9 lg:w-10 lg:h-10 bg-emerald-500 rounded-full flex items-center justify-center text-white text-xs md:text-sm lg:text-base font-semibold flex-shrink-0">
                    {selectedCashier.initials}
                    </div>
                    <div className="flex-1 text-left">
                    <p className="font-semibold text-gray-900 text-[10px] md:text-xs lg:text-sm">{selectedCashier.name}</p>
                    <p className="text-[9px] md:text-[10px] lg:text-xs text-gray-500">{selectedCashier.level}</p>
                    </div>
                      <i className="ri-check-line text-emerald-600 text-sm md:text-base lg:text-lg"></i>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 md:p-2.25 lg:p-5">
          <div className="flex items-center justify-between mb-1.5 md:mb-2 lg:mb-3.5">
            <div className="flex items-center gap-1.5 md:gap-1.75">
              <span className="text-[10px] md:text-[10px] lg:text-sm font-semibold text-gray-900">Product Added</span>
              <span className="w-3 h-3 md:w-3.5 md:h-3.5 lg:w-5 lg:h-5 bg-emerald-500 text-white text-[7px] md:text-[8px] lg:text-[11px] font-bold rounded-full flex items-center justify-center">
                {cartItems.length}
              </span>
            </div>
            {cartItems.length > 0 && (
              <button onClick={clearAll} className="text-[10px] md:text-[10px] lg:text-sm text-red-500 hover:text-red-600 font-medium flex items-center gap-1">
                <i className="ri-close-line text-xs"></i>
                Clear all
              </button>
            )}
          </div>

          <div className="space-y-1.25 md:space-y-1.5 lg:space-y-2.5">
            {cartItems.map((item) => (
              <div key={item.id} className="flex gap-2 md:gap-2.25 lg:gap-3 p-2 md:p-2.25 lg:p-3 bg-gray-50 rounded-lg">
                <div className="w-11 h-11 md:w-12 md:h-12 lg:w-16 lg:h-16 rounded-lg overflow-hidden flex-shrink-0 bg-gray-50 flex items-center justify-center">
                  {item.image ? (
                  <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] md:text-xs lg:text-sm font-bold text-gray-600">
                      {getPlaceholderText(item.name)}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-semibold text-gray-900 text-[10px] md:text-[10px] lg:text-sm mb-0.25 md:mb-0.5 lg:mb-1 line-clamp-2">
                      {item.name}
                    </h4>
                    <span className="text-[10px] md:text-[11px] lg:text-sm font-semibold text-gray-900 whitespace-nowrap">
                      Rp {item.price.toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[9px] md:text-[9.5px] lg:text-xs text-gray-500 mb-0.25 md:mb-0.5 lg:mb-1.25">{item.unit}</p>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center bg-white rounded-full border border-gray-200 shadow-sm overflow-hidden">
                      <button
                        onClick={() => updateQuantity(item.id, -1)}
                        className="w-6 h-6 md:w-6 md:h-6 lg:w-7 lg:h-7 flex items-center justify-center hover:bg-gray-100 active:scale-95 text-gray-700 transition-colors"
                      >
                        <i className="ri-subtract-line text-xs md:text-xs lg:text-sm"></i>
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) => setQuantityValue(item.id, parseInt(e.target.value || '0', 10))}
                        className="w-10 md:w-10 lg:w-12 h-6 md:h-6 lg:h-7 text-center text-[10px] md:text-[11px] lg:text-sm font-semibold border-0 border-x border-gray-200 focus:ring-0 focus:outline-none appearance-none [-moz-appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none bg-transparent"
                      />
                      <button
                        onClick={() => updateQuantity(item.id, 1)}
                        className="w-6 h-6 md:w-6 md:h-6 lg:w-7 lg:h-7 flex items-center justify-center text-white btn-orange-gradient active:scale-95 transition-colors"
                      >
                        <i className="ri-add-line text-xs md:text-xs lg:text-sm"></i>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t p-2 md:p-2.1 lg:p-5 space-y-2 md:space-y-2.1 lg:space-y-4 sticky bottom-0 bg-white">
          <div className="flex justify-between items-center">
            <span className="text-[11px] md:text-[12px] lg:text-lg font-bold text-gray-900">Total</span>
            <span className="text-[11px] md:text-[12px] lg:text-lg font-bold text-gray-900">Rp {total.toLocaleString()}</span>
          </div>

          <button
            className="w-full py-2 md:py-2.4 lg:py-4 bg-emerald-500 text-white font-semibold rounded-lg md:rounded-xl hover:bg-emerald-600 transition-colors whitespace-nowrap text-[10px] md:text-[12px] lg:text-base"
            onClick={() => {
              setShowPayModal(true);
              setPayMethod('cash');
              setIsDebt(false);
              setManualCustomerName('');
              setManualCustomerPhone('');
              setPaidAmount('0');
            }}
          >
            Bayar
          </button>
        </div>
      </div>

      {/* Mobile Cart Bottom Sheet */}
      {showCart && (
        <div className="md:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowCart(false)}></div>
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl max-h-[85vh] flex flex-col">
            <div className="p-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-gray-900">Bills</h2>
                <span className="w-5 h-5 bg-emerald-500 text-white text-[11px] font-bold rounded-full flex items-center justify-center">
                  {cartItems.length}
                </span>
              </div>
              <button
                onClick={() => setShowCart(false)}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100"
              >
                <i className="ri-close-line text-xl text-gray-600"></i>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-semibold text-gray-900">Product Added</span>
                {cartItems.length > 0 && (
                  <button onClick={clearAll} className="text-xs text-red-500 hover:text-red-600 font-medium flex items-center gap-1">
                    <i className="ri-close-line"></i>
                    Clear all
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {cartItems.map((item) => (
                  <div key={item.id} className="flex gap-3 p-3 bg-gray-50 rounded-lg">
                    <div className="w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 bg-gray-50 flex items-center justify-center">
                      {item.image ? (
                      <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-xs font-bold text-gray-600">
                          {getPlaceholderText(item.name)}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-semibold text-gray-900 text-sm mb-1">{item.name}</h4>
                      <p className="text-xs text-gray-500 mb-2">{item.unit}</p>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center bg-white rounded-full border border-gray-200 shadow-sm overflow-hidden">
                          <button
                            onClick={() => updateQuantity(item.id, -1)}
                            className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 active:scale-95 text-gray-700 transition-colors"
                          >
                            <i className="ri-subtract-line text-sm"></i>
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) => setQuantityValue(item.id, parseInt(e.target.value || '0', 10))}
                            className="w-12 h-8 text-center text-sm font-semibold border-0 border-x border-gray-200 focus:ring-0 focus:outline-none appearance-none [-moz-appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none bg-transparent"
                          />
                          <button
                            onClick={() => updateQuantity(item.id, 1)}
                            className="w-8 h-8 flex items-center justify-center text-white btn-orange-gradient active:scale-95 transition-colors"
                          >
                            <i className="ri-add-line text-sm"></i>
                          </button>
                        </div>
                        <p className="text-sm font-bold text-gray-900">Rp {item.price.toLocaleString()}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t p-4 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-base font-bold text-gray-900">Total</span>
                <span className="text-base font-bold text-gray-900">Rp {total.toLocaleString()}</span>
              </div>

              <button
                className="w-full py-3 bg-emerald-500 text-white font-semibold rounded-xl hover:bg-emerald-600 transition-colors"
                onClick={() => {
                  setShowCart(false);
                  setShowPayModal(true);
                  setPayMethod('cash');
                  setIsDebt(false);
                  setManualCustomerName('');
                  setManualCustomerPhone('');
                  setPaidAmount(formatCurrencyInput(total));
                }}
              >
                Bayar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Floating Pay Button */}
      {cartItems.length > 0 && !showSidebar && (
        <div className="md:hidden fixed bottom-4 left-4 right-4 z-40">
          <button
            onClick={() => setShowCart(true)}
            className="w-full bg-emerald-500 text-white font-bold rounded-2xl py-4 px-6 shadow-2xl hover:shadow-emerald-500/50 transition-all duration-300 flex items-center justify-between active:scale-95"
          >
            <div className="flex items-center gap-3">
              <div className="relative">
                <i className="ri-shopping-cart-2-fill text-2xl"></i>
                <span className="absolute -top-2 -right-2 w-5 h-5 bg-orange-500 text-white text-xs font-bold rounded-full flex items-center justify-center">
                  {cartItems.length}
                </span>
              </div>
              <div className="text-left">
                <p className="text-xs text-white/80 font-medium">Total</p>
                <p className="text-lg font-bold">Rp {total.toLocaleString()}</p>
              </div>
            </div>
            <span className="text-base font-semibold">Bayar</span>
          </button>
        </div>
      )}

      {showAddModal && selectedProduct && (
        <AddToCartModal
          product={selectedProduct}
          onClose={() => setShowAddModal(false)}
          onAdd={handleAddToCart}
        />
      )}

      {/* Success Modal */}
      {showSuccessModal && transactionData && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5">
              {/* Success indicator */}
              <div className="flex justify-center mb-4">
                <div className="w-16 h-16 bg-green-500/10 rounded-full flex items-center justify-center">
                  <i className="ri-checkbox-circle-fill text-4xl text-green-500"></i>
                </div>
              </div>
              
              {/* Title */}
              <h2 className="text-lg font-bold text-gray-900 text-center mb-1">
                Transaksi Berhasil!
              </h2>
              
              {/* Transaction ID */}
              <p className="text-xs text-gray-600 text-center mb-4">
                ID: {transactionData.id}
              </p>
              
              {/* Transaction Summary */}
              <div className="bg-gray-50 rounded-2xl p-4 mb-5">
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-700">Total Tagihan</span>
                    <span className="text-sm font-semibold text-gray-900">
                      {formatCurrency(transactionData.total)}
                    </span>
                </div>
                
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-700">Pembayaran</span>
                    <span className="text-sm font-semibold text-gray-900">
                      {formatCurrency(transactionData.paid)}
                    </span>
                </div>
                
                  <div className="border-t border-gray-200 pt-2 mt-2"></div>
                  
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold text-gray-900">Kembalian</span>
                    <span className="text-sm font-bold text-green-600">
                      {formatCurrency(transactionData.isDebt ? 0 : transactionData.change)}
                  </span>
                </div>
              </div>
            </div>
            
            {/* Action Buttons */}
              <div className="flex gap-3">
              <button
                onClick={handlePrintReceipt}
                  className="flex-1 py-3 bg-blue-500 text-white rounded-xl font-semibold hover:bg-blue-600 transition-colors flex items-center justify-center gap-2"
              >
                <i className="ri-printer-line text-lg"></i>
                Cetak Struk
              </button>
              <button
                onClick={handleCloseSuccessModal}
                  className="flex-1 py-3 bg-green-500 text-white rounded-xl font-semibold hover:bg-green-600 transition-colors flex items-center justify-center gap-2"
              >
                <i className="ri-check-line text-lg"></i>
                Selesai
              </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showPayModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-3 md:p-4 lg:p-4">
          <div className="bg-white rounded-xl md:rounded-2xl w-full max-w-2xl max-h-[95vh] md:max-h-[90vh] overflow-y-auto">
            <div className="p-3 md:p-4 lg:p-6 border-b border-gray-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-base md:text-lg lg:text-xl font-bold text-gray-900">Pembayaran</h3>
                <p className="text-[10px] md:text-xs lg:text-sm text-gray-500">Selesaikan transaksi</p>
              </div>
              <button
                onClick={() => setShowPayModal(false)}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 cursor-pointer active:scale-95"
              >
                <span className="ri-close-line w-5 h-5 flex items-center justify-center text-gray-600"></span>
              </button>
            </div>

            <div className="p-3 md:p-4 lg:p-6 space-y-3 md:space-y-4 lg:space-y-6">
              <div className="bg-gray-50 rounded-lg md:rounded-xl p-2.5 md:p-3 lg:p-4 flex items-center justify-between">
                <span className="text-[10px] md:text-xs lg:text-sm font-medium text-gray-600">Total Bayar</span>
                <span className="text-lg md:text-xl lg:text-2xl font-bold text-gray-900">Rp {total.toLocaleString()}</span>
              </div>

              <div className="flex gap-2 md:gap-2.5 lg:gap-3">
                {(['cash', 'digital', 'qris'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => {
                      setPayMethod(m);
                      if (m === 'cash') {
                        setPaidAmount('0');
                      } else {
                        setPaidAmount(formatCurrencyInput(total));
                        if (m === 'digital') {
                          setDigitalMethod('OVO');
                        }
                      }
                    }}
                    className={`flex-1 py-2 md:py-2.5 lg:py-3 rounded-lg font-semibold text-[10px] md:text-xs lg:text-sm border transition-all active:scale-95 ${
                      payMethod === m
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-600'
                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {m === 'cash' ? 'Cash' : m === 'digital' ? 'Digital' : 'QRIS'}
                  </button>
                ))}
              </div>

              {payMethod === 'cash' && (
                <div className="space-y-2.5 md:space-y-3 lg:space-y-4">
                  <p className="text-[10px] md:text-xs lg:text-sm font-semibold text-gray-700">Nominal Cepat</p>
                  <div className="grid grid-cols-3 gap-1.5 md:gap-2">
                    {(() => {
                      const allAmounts = [5000, 10000, 20000, 50000, 100000];
                      const quickAmounts = allAmounts.filter((amount) => amount > total);
                      const displayAmounts = quickAmounts.length > 0 ? quickAmounts : allAmounts;
                      
                      return displayAmounts.map((nominal) => {
                        const currentPaid = parseCurrencyInput(paidAmount);
                        const isSelected = currentPaid === nominal;
                        return (
                      <button
                        key={nominal}
                            onClick={() => setPaidAmount(formatCurrencyInput(nominal))}
                            className={`px-1.5 md:px-2 lg:px-4 py-2 md:py-2.5 lg:py-3 rounded-lg text-[10px] md:text-xs lg:text-sm font-semibold active:scale-95 transition-all ${
                              isSelected
                                ? 'bg-emerald-50 border-2 border-emerald-500 text-emerald-600'
                                : 'bg-gray-100 hover:bg-gray-200 border-2 border-transparent text-gray-800'
                            }`}
                          >
                            Rp {nominal.toLocaleString('id-ID')}
                      </button>
                        );
                      });
                    })()}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 md:gap-3 lg:gap-4">
                    <div>
                      <label className="block text-[10px] md:text-xs lg:text-sm font-semibold text-gray-700 mb-1.5 md:mb-2">Jumlah Dibayar</label>
                      <input
                        type="text"
                        value={paidAmount}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^\d]/g, '');
                          if (cleaned === '') {
                            setPaidAmount('0');
                          } else {
                            setPaidAmount(formatCurrencyInput(parseInt(cleaned, 10)));
                          }
                        }}
                        className="w-full px-2.5 md:px-3 lg:px-4 py-1.5 md:py-2 lg:py-2.5 border border-gray-300 rounded-lg text-[10px] md:text-xs lg:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] md:text-xs lg:text-sm font-semibold text-gray-700 mb-1.5 md:mb-2">Kembalian</label>
                      <div className="w-full px-2.5 md:px-3 lg:px-4 py-1.5 md:py-2 lg:py-2.5 border border-gray-200 rounded-lg bg-gray-50 text-[10px] md:text-xs lg:text-sm font-bold text-gray-900">
                        {formatCurrency(change)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {payMethod === 'digital' && (
                <div className="space-y-2.5 md:space-y-3 lg:space-y-4">
                  <div className="space-y-1.5 md:space-y-2">
                    <p className="text-[10px] md:text-xs lg:text-sm font-semibold text-gray-700">Pilih metode digital</p>
                    <div className="grid grid-cols-2 gap-1.5 md:gap-2 lg:gap-3">
                      {['OVO', 'DANA', 'GoPay', 'LinkAja', 'm-Banking', 'Transfer Bank'].map((method) => (
                        <button
                          key={method}
                          onClick={() => setDigitalMethod(method)}
                          className={`w-full py-2 md:py-2.5 lg:py-3 rounded-lg text-[10px] md:text-xs lg:text-sm font-semibold border transition-all active:scale-95 ${
                            digitalMethod === method
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                              : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          {method}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 md:gap-3 lg:gap-4">
                    <div>
                      <label className="block text-[10px] md:text-xs lg:text-sm font-semibold text-gray-700 mb-1.5 md:mb-2">Jumlah Dibayar</label>
                      <input
                        type="text"
                        value={paidAmount}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^\d]/g, '');
                          if (cleaned === '') {
                            setPaidAmount('0');
                          } else {
                            setPaidAmount(formatCurrencyInput(parseInt(cleaned, 10)));
                          }
                        }}
                        className="w-full px-2.5 md:px-3 lg:px-4 py-1.5 md:py-2 lg:py-2.5 border border-gray-300 rounded-lg text-[10px] md:text-xs lg:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] md:text-xs lg:text-sm font-semibold text-gray-700 mb-1.5 md:mb-2">Kembalian</label>
                      <div className="w-full px-2.5 md:px-3 lg:px-4 py-1.5 md:py-2 lg:py-2.5 border border-gray-200 rounded-lg bg-gray-50 text-[10px] md:text-xs lg:text-sm font-bold text-gray-900">
                        {formatCurrency(Math.max(0, parseCurrencyInput(paidAmount) - total))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {payMethod === 'qris' && (
                <div className="space-y-2.5 md:space-y-3">
                  <div className="bg-gray-50 rounded-lg p-2.5 md:p-3">
                  <p className="text-[10px] md:text-xs lg:text-sm text-gray-600">Pembayaran non-tunai akan otomatis disamakan dengan total.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 md:gap-3 lg:gap-4">
                    <div>
                      <label className="block text-[10px] md:text-xs lg:text-sm font-semibold text-gray-700 mb-1.5 md:mb-2">Jumlah Dibayar</label>
                      <input
                        type="text"
                        value={paidAmount}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^\d]/g, '');
                          if (cleaned === '') {
                            setPaidAmount('0');
                          } else {
                            setPaidAmount(formatCurrencyInput(parseInt(cleaned, 10)));
                          }
                        }}
                        className="w-full px-2.5 md:px-3 lg:px-4 py-1.5 md:py-2 lg:py-2.5 border border-gray-300 rounded-lg text-[10px] md:text-xs lg:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] md:text-xs lg:text-sm font-semibold text-gray-700 mb-1.5 md:mb-2">Kembalian</label>
                      <div className="w-full px-2.5 md:px-3 lg:px-4 py-1.5 md:py-2 lg:py-2.5 border border-gray-200 rounded-lg bg-gray-50 text-[10px] md:text-xs lg:text-sm font-bold text-gray-900">
                        {formatCurrency(Math.max(0, parseCurrencyInput(paidAmount) - total))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2.5 md:space-y-3">
                <label className="flex items-center gap-2.5 md:gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isDebt}
                    onChange={(e) => setIsDebt(e.target.checked)}
                    className="w-4 h-4 md:w-5 md:h-5 rounded border-gray-300 text-emerald-600 focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="text-[10px] md:text-xs lg:text-sm text-gray-800 font-medium">Tandai sebagai piutang</span>
                </label>
              </div>

              <div className="space-y-2.5 md:space-y-3">
                <div>
                    <label className="block text-[10px] md:text-xs lg:text-sm font-medium text-gray-700 mb-1.5 md:mb-2">Nama Pelanggan</label>
                    <input
                      type="text"
                      value={manualCustomerName}
                      onChange={(e) => setManualCustomerName(e.target.value)}
                      placeholder="Masukkan nama pelanggan"
                    className="w-full px-2.5 md:px-3 lg:px-4 py-1.5 md:py-2 lg:py-2.5 border border-gray-300 rounded-lg text-[10px] md:text-xs lg:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                    />
                  </div>
                <div>
                    <label className="block text-[10px] md:text-xs lg:text-sm font-medium text-gray-700 mb-1.5 md:mb-2">Nomor Telepon (opsional)</label>
                    <input
                      type="tel"
                      value={manualCustomerPhone}
                      onChange={(e) => setManualCustomerPhone(e.target.value)}
                      placeholder="08xxxxxxxxxx"
                    className="w-full px-2.5 md:px-3 lg:px-4 py-1.5 md:py-2 lg:py-2.5 border border-gray-300 rounded-lg text-[10px] md:text-xs lg:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                    />
                  </div>
              </div>

              {transactionError && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-sm text-red-600">{transactionError}</p>
                </div>
              )}

              <div className="flex gap-2 md:gap-2.5 lg:gap-3 pt-2">
                <button
                  className="flex-1 py-2 md:py-2.5 lg:py-3 bg-gray-100 text-gray-700 rounded-lg font-medium hover:bg-gray-200 transition-colors cursor-pointer text-xs md:text-sm lg:text-base active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={() => {
                    setShowPayModal(false);
                    setTransactionError(null);
                  }}
                  disabled={processingTransaction}
                >
                  Batal
                </button>
                <button
                  className="flex-1 py-2 md:py-2.5 lg:py-3 bg-emerald-500 text-white rounded-lg font-bold hover:bg-emerald-600 transition-colors cursor-pointer text-xs md:text-sm lg:text-base active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  onClick={handleProcessPayment}
                  disabled={processingTransaction}
                >
                  {processingTransaction ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Memproses...
                    </>
                  ) : (
                    'Proses Pembayaran'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Buka Kasir */}
      {showBukaKasirModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl p-5 w-full max-w-sm space-y-4">
            <h2 className="text-lg font-bold text-gray-900">Buka Kasir</h2>
            <p className="text-sm text-gray-600">
              Masukkan kas awal / uang kembalian sebelum mulai menerima pesanan.
            </p>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">
                Kas Awal / Uang Kembalian
              </label>
              <input
                type="number"
                value={saldoAwalInput}
                onChange={(e) => setSaldoAwalInput(e.target.value)}
                placeholder="Contoh: 10000"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">
                Catatan (opsional)
              </label>
              <textarea
                value={catatanBuka}
                onChange={(e) => setCatatanBuka(e.target.value)}
                placeholder="Contoh: Shift pagi"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 min-h-[72px]"
              />
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowBukaKasirModal(false)}
                disabled={loadingKasir}
                className="flex-1 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-medium hover:bg-gray-200 disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={loadingKasir}
                onClick={async () => {
                  const saldo = Number(saldoAwalInput || '0');
                  if (Number.isNaN(saldo) || saldo < 0) {
                    return;
                  }
                  try {
                    setLoadingKasir(true);
                    await bukaKasirApi({
                      saldoAwal: saldo,
                      catatan: catatanBuka,
                      permanen: false,
                    });
                    setShowBukaKasirModal(false);
                  } catch (e) {
                    console.error('Gagal buka kasir:', e);
                  } finally {
                    setLoadingKasir(false);
                  }
                }}
                className="flex-1 py-2 rounded-lg bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-600 disabled:opacity-60"
              >
                {loadingKasir ? 'Menyimpan...' : 'Simpan & Buka Kasir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* (Opsional) Modal Ringkasan Tutup Kasir jika hari berganti */}
      {showRingkasanTutup && tutupKasirData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in" onClick={() => setShowRingkasanTutup(false)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden animate-slide-up" onClick={(e) => e.stopPropagation()}>
            {/* Header dengan gradient */}
            <div className="bg-gradient-to-br from-emerald-500 via-emerald-600 to-emerald-700 px-6 py-8 text-white relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16"></div>
              <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/10 rounded-full -ml-12 -mb-12"></div>
              <div className="relative z-10">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center shadow-lg">
                    <i className="ri-bar-chart-box-line text-3xl"></i>
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold">Ringkasan Penjualan</h2>
                    <p className="text-emerald-50 text-sm">Hari sebelumnya</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4 bg-gradient-to-b from-gray-50 to-white">
              {/* Stat Cards */}
              <div className="grid grid-cols-2 gap-3">
                {/* Total Transaksi */}
                <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-2xl p-4 border border-blue-200/50 shadow-sm">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-blue-500 flex items-center justify-center">
                      <i className="ri-receipt-line text-white text-lg"></i>
                    </div>
                    <div className="flex-1">
                      <p className="text-xs font-medium text-blue-700">Total Transaksi</p>
                      <p className="text-xl font-bold text-blue-900">{tutupKasirData.total_transaksi}</p>
                    </div>
                  </div>
                </div>

                {/* Total Pendapatan */}
                <div className="bg-gradient-to-br from-emerald-50 to-emerald-100 rounded-2xl p-4 border border-emerald-200/50 shadow-sm">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500 flex items-center justify-center">
                      <i className="ri-money-dollar-circle-line text-white text-lg"></i>
                    </div>
                    <div className="flex-1">
                      <p className="text-xs font-medium text-emerald-700">Total Pendapatan</p>
                      <p className="text-lg font-bold text-emerald-900">Rp {tutupKasirData.total.toLocaleString('id-ID')}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Detail Breakdown */}
              <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-sm">
                <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <i className="ri-file-list-3-line text-emerald-600"></i>
                  Rincian Transaksi
                </h3>
                
                <div className="space-y-2.5">
                  {tutupKasirData.diskon > 0 && (
                    <div className="flex items-center justify-between py-2 border-b border-gray-100">
                      <span className="text-sm text-gray-600 flex items-center gap-2">
                        <i className="ri-price-tag-3-line text-red-500"></i>
                        Diskon
                      </span>
                      <span className="text-sm font-semibold text-red-600">
                        -Rp {tutupKasirData.diskon.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                  
                  {tutupKasirData.pajak > 0 && (
                    <div className="flex items-center justify-between py-2 border-b border-gray-100">
                      <span className="text-sm text-gray-600 flex items-center gap-2">
                        <i className="ri-file-paper-2-line text-amber-500"></i>
                        Pajak
                      </span>
                      <span className="text-sm font-semibold text-gray-900">
                        Rp {tutupKasirData.pajak.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                  
                  {tutupKasirData.biaya_lainnya > 0 && (
                    <div className="flex items-center justify-between py-2 border-b border-gray-100">
                      <span className="text-sm text-gray-600 flex items-center gap-2">
                        <i className="ri-wallet-3-line text-purple-500"></i>
                        Biaya Lainnya
                      </span>
                      <span className="text-sm font-semibold text-gray-900">
                        Rp {tutupKasirData.biaya_lainnya.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                  
                  {tutupKasirData.tunai > 0 && (
                    <div className="flex items-center justify-between py-2 border-b border-gray-100">
                      <span className="text-sm text-gray-600 flex items-center gap-2">
                        <i className="ri-money-cny-circle-line text-green-500"></i>
                        Tunai
                      </span>
                      <span className="text-sm font-semibold text-green-600">
                        Rp {tutupKasirData.tunai.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                  
                  {tutupKasirData.nontunai > 0 && (
                    <div className="flex items-center justify-between py-2 border-b border-gray-100">
                      <span className="text-sm text-gray-600 flex items-center gap-2">
                        <i className="ri-bank-card-line text-blue-500"></i>
                        Non-Tunai
                      </span>
                      <span className="text-sm font-semibold text-blue-600">
                        Rp {tutupKasirData.nontunai.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                </div>

                {/* Grand Total */}
                <div className="mt-4 pt-4 border-t-2 border-dashed border-gray-300">
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold text-gray-900 flex items-center gap-2">
                      <i className="ri-wallet-line text-emerald-600"></i>
                      Grand Total
                    </span>
                    <span className="text-xl font-bold bg-gradient-to-r from-emerald-600 to-emerald-700 bg-clip-text text-transparent">
                      Rp {tutupKasirData.total.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Saldo Kas */}
              <div className="bg-gradient-to-r from-amber-50 to-orange-50 rounded-2xl p-4 border border-amber-200/50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-amber-500 flex items-center justify-center shadow-md">
                      <i className="ri-safe-line text-white text-xl"></i>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-amber-700">Saldo Kas</p>
                      <p className="text-lg font-bold text-amber-900">Rp {tutupKasirData.saldo_kas.toLocaleString('id-ID')}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Button */}
            <div className="px-6 py-5 bg-gray-50 border-t border-gray-200">
              <button
                type="button"
                onClick={() => setShowRingkasanTutup(false)}
                className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white rounded-xl font-semibold hover:from-emerald-600 hover:to-emerald-700 active:scale-[0.98] transition-all shadow-lg hover:shadow-xl flex items-center justify-center gap-2 min-h-[44px] touch-manipulation"
              >
                <i className="ri-check-line text-lg"></i>
                Tutup Ringkasan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
