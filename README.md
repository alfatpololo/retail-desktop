This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Desktop App (Tauri) — Windows & macOS

Project ini sudah pakai `output: "export"` di `next.config.ts`, jadi mode production Tauri akan load UI dari folder `out/`.

## Printer permissions / cara cetak di desktop

Di code saat ini, mode cetak yang paling “pasti jalan” untuk desktop adalah **Mode Sistem**:

- **Mode Sistem (disarankan)**: pakai `window.print()` sehingga aplikasi menggunakan **printer driver OS** (Windows/macOS). Ini paling kompatibel di Tauri dan cocok untuk thermal printer yang sudah ter-install drivernya.

Untuk **silent print struk (ESC/POS)** di Desktop (Tauri), project ini sekarang punya native bridge:

- **LAN (TCP raw)**: kirim ESC/POS ke `IP:9100` (umum untuk printer thermal LAN).
- **USB / Bluetooth**: lewat **serial port** (COMx di Windows / `/dev/tty*` di macOS). Cocok untuk printer yang muncul sebagai serial/virtual COM.

Mode lain di halaman Settings (`USB` / `Bluetooth`) pada versi web memakai **WebUSB/WebBluetooth** (API browser). Di desktop app (Tauri) API tersebut sering **tidak tersedia / tidak kompatibel**, jadi untuk USB/BT di desktop gunakan opsi serial port di Settings.

- **Native ESC/POS (advanced)**: perlu implementasi bridge di `src-tauri/` (Rust) untuk kirim bytes ESC/POS via USB/Serial/Bluetooth atau network (TCP 9100). Kalau kamu sebutkan tipe printer & koneksinya, kita bisa buatkan command + permission yang tepat.

### Prerequisites

#### Tools yang dibutuhkan (dengan link resmi)

- **Node.js (disarankan LTS v20)**: [nodejs.org](https://nodejs.org/en/download)
- **Rust toolchain (rustup)**: [rustup.rs](https://rustup.rs/)
- **Tauri CLI**: sudah ada sebagai dependency project (cukup `npm install`, tidak perlu install global)

#### Prerequisites per OS

- **macOS**
  - Xcode Command Line Tools: jalankan `xcode-select --install`
- **Windows**
  - Microsoft Visual Studio Build Tools (pilih workload **Desktop development with C++**): [visualstudio.microsoft.com](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
  - WebView2 Runtime: [Microsoft WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)

### Jalankan Desktop (dev)

```bash
npm install
npm run tauri dev
```

Catatan: ini akan otomatis menjalankan `npm run dev` (Next dev server) lalu Tauri membuka window yang mengarah ke `http://localhost:3000`.

### Build Desktop (installer/app)

```bash
npm install
npm run tauri build
```

Output bundling biasanya ada di `src-tauri/target/release/bundle/`.

### Build untuk Windows & macOS

- Untuk hasil paling stabil, **build di OS target** (build Windows di Windows, build macOS di macOS).
- Cross-compile Windows dari macOS butuh setup tambahan dan sering lebih ribet.

### Output file hasil build

- **macOS**: biasanya `.app` dan/atau `.dmg` di `src-tauri/target/release/bundle/`
- **Windows**: biasanya `.msi` dan/atau `.exe` di `src-tauri/target/release/bundle/`

## Output Windows (.exe / .msi) + link download

### Cara 1 (disarankan): Build langsung di Windows

1) Install prerequisites Windows:
- **Node.js (LTS v20)**: [nodejs.org](https://nodejs.org/en/download)
- **Rust (rustup)**: [rustup.rs](https://rustup.rs/)
- **Visual Studio Build Tools** (workload **Desktop development with C++**): [visualstudio.microsoft.com](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
- **WebView2 Runtime**: [Microsoft WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)

2) Copy/clone project ini ke Windows, lalu jalankan:

```bash
npm install
npm run tauri:build
```

3) Ambil file installer:
- Biasanya ada di `src-tauri/target/release/bundle/`
- Umumnya muncul di:
  - `src-tauri/target/release/bundle/msi/` → **.msi**
  - `src-tauri/target/release/bundle/nsis/` → **.exe**

4) “Link download”:
- Upload file `.msi` / `.exe` ke Google Drive / Dropbox / atau buat GitHub Release lalu attach file.

### Cara 2: Build Windows otomatis via GitHub Actions (download dari Artifacts)

Repo ini sudah ada workflow: `.github/workflows/tauri-build.yml`.

Langkah:
1) Push project ke GitHub (branch `main`)
2) Buka tab **Actions** → workflow **Build Tauri Bundles**
3) Setelah selesai, download dari **Artifacts**:
   - `bundles-windows-latest` (isi `.msi/.exe`)
   - `bundles-macos-latest`

### (Opsional) Generate icon app

Saat siap packaging, kamu bisa generate icon platform:

```bash
npm run tauri:icon
```

### Troubleshooting cepat

- **`npm install` error permission (macOS)**: paling aman pakai Node dari `nodejs.org` atau pakai `nvm` (hindari npm global yang “terkunci”).
- **`Unexpected end of JSON input` di `node_modules/node-releases/.../envs.json`**: `node_modules` kamu corrupt. Fix paling cepat:
  - Stop semua dev server dulu (Ctrl+C)
  - Jalankan `npm run reinstall`
  - Kalau masih gagal:
    - `npm cache clean --force`
    - hapus ulang `node_modules` (pastikan benar-benar hilang)
    - `npm install --no-audit --no-fund`
  - Kalau errornya “tetap” di file yang sama, coba repair cepat:
    - hapus folder: `rm -rf node_modules/node-releases`
    - lalu: `npm install --no-audit --no-fund`
  - Jika ada **EPERM/EACCES** ke `~/.npm`, benerin ownership:
    - `sudo chown -R "$(whoami)" ~/.npm`
- **Windows build error MSVC**: pastikan “Desktop development with C++” + Windows SDK terpasang, lalu restart terminal.
- **WebView2 belum ada**: install WebView2 Runtime (link di atas), lalu coba ulang `npm run tauri dev/build`.
- **Printer USB tidak muncul sebagai COM/TTY**: gunakan **Mode Sistem** (driver OS) atau **LAN (TCP 9100)** jika printer mendukung.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!
