# PLAN PENGUJIAN FINAL MENYELURUH — KAOS KAMI (MULTI-POV REALISTIS)

> **Tujuan:** Memastikan seluruh ekosistem **Kaos Kami** (`kaoskami.biz.id`) benar-benar siap produksi, lolos verifikasi merchant **iPaymu**, tahan uji pengguna manusia nyata (bukan sekadar skrip bot), dan sinkron antara **Web Pelanggan, Panel Admin/Workshop, dan Sistem Eksternal**.
>
> **Aturan Status:** AI dilarang mencentang `[x]` sebelum Owner menguji langsung di layar nyata (`AGENTS.md` §1 & §10).

---

## BAGIAN A — POV 1: PEMBELI SUNGGUHAN (MANUSIA NYATA)

### Skenario 1.1 — Pengunjung Baru / Tim Verifikasi iPaymu (Tanpa Login, Beli Katalog Ready-Stock)
*Simulasi perilaku nyata orang awam yang baru pertama kali membuka website dan langsung ingin membeli kaos jadi:*
1. Buka `https://kaoskami.biz.id` (mode Incognito, tanpa login, tanpa cookie dev).
2. Scroll halaman utama, periksa kejelasan harga, foto produk, tombol **Katalog / Belanja**, dan tautan legalitas di footer (`/terms`, `/refund`, `/faq`, `/contact`).
3. Pilih salah satu dari minimal **5 produk ready-stock** di etalase/katalog (bukan desain kustom 3D), pilih ukuran `L` dan klik **Masukkan Keranjang**.
4. Buka Drawer Keranjang → klik **Checkout**.
5. Isi data secara wajar: Nama penerima, Nomor WA aktif (`08...`), pilih metode pengiriman (`Ambil di Workshop` / `Gratis Antar Makassar` / `Ekspedisi Luar Kota`), masukkan alamat lengkap.
6. Verifikasi langkah pembayaran:
   - Pastikan pesanan ready-stock **langsung berstatus `PENDING_PAYMENT`** (tidak tertahan di `DESIGN_REVIEW`).
   - Pastikan **QRIS Direct iPaymu** dan/atau **Link Halaman Pembayaran iPaymu (`paymentUrl`)** muncul jelas dalam < 5 detik.
   - Uji scan/bayar nominal riil (atau cek status pending muncul di halaman invoice `/orders/[id]`).

### Skenario 1.2 — Pembeli Kustom Studio 3D (Dari Nol Hingga Simpan & Pesan)
*Simulasi pengguna kreatif yang mencoba Studio 3D di Laptop & HP:*
1. Buka `/studio` di **Desktop (`1440×900`)** dan **HP (`390×844`)**.
2. Ganti model pakaian (`T-Shirt` → `Hoodie` → `Longsleeve`), ganti warna kain (Hitam, Putih, Navy), dan putar kamera 360° (Pastikan baju tidak tertutup HUD bawah atau tombol WhatsApp).
3. Unggah gambar PNG/JPG (resolusi tinggi & resolusi kecil untuk menguji peringatan ukuran), geser/perbesar stiker dengan Gizmo, lalu klik bagian belakang baju untuk tambah teks/gambar ke-2.
4. Uji batas maksimal sablon **35.0 cm** (pastikan sistem menolak/membatasi ukuran berlebih dan harga otomatis terhitung akurat).
5. Klik **Unduh Mockup PNG** (uji mode tamu & member) dan klik **Simpan ke Desain Saya**.

### Skenario 1.3 — Member Pelanggan di Dashboard User (`/dashboard/orders`)
*Simulasi pelanggan yang kembali untuk mengecek pesanan, melengkapi profil, dan pesan ulang:*
1. Login ke `/dashboard/orders`.
2. Cek header: Avatar karakter SVG tampil rapi, status `WA Terverifikasi`, lonceng **Notifikasi** menampilkan update pesanan terbaru secara instan, dan checklist **Siap Pesan Kilat (`x/3`)** terbaca jelas.
3. Buka tab **Akun, Alamat & Voucher**:
   - Pilih salah satu dari **8 Avatar Karakter SVG** → refresh halaman → pastikan avatar tersimpan permanen.
   - Jika nomor WA belum terverifikasi, klik **Verifikasi WA** → terima OTP 6 digit di WhatsApp → masukkan kode → status berubah menjadi hijau **`WA Terverifikasi`**.
   - Klik **Saya Setuju** pada kartu **Ketentuan Pesanan & Garansi** → checklist naik ke **`3/3` (Siap Pesan Kilat)**.
   - Tambah alamat baru menggunakan **Pilih Titik di Peta (OSM)** → jadikan Alamat Utama → edit → hapus salah satu alamat.
   - Buka bagian **Voucher Promo Tersedia** → klik **Salin** pada kode voucher (`FREESHIPMKS` / `MAKASSARHEBAT`).
4. Buka tab **Desain Saya**:
   - Pastikan kartu desain menampilkan gambar mockup atau siluet pakaian berwarna sesuai produk.
   - Klik **Lihat** → tes ganti sudut `Tampak Depan` / `Belakang` → tekan `Escape` (harus menutup mulus).
   - Klik menu **`•••`** → tes **Ganti Nama** → simpan → judul berubah.
   - Klik **Pesan** → pilih ukuran `XL`, jumlah `2` → masukkan ke keranjang → pastikan subtotal & isi keranjang benar.
5. Buka tab **Pesanan**:
   - Uji seluruh filter (`Semua`, `Diproses`, `Dikirim`, `Selesai`, `Dibatalkan`).
   - Klik **Detail** pada pesanan → periksa 7 langkah **Perjalanan Pesanan**, peta lokasi antar, tombol **Lihat Nota**, **Tanya Admin**, dan **Lapor Masalah** (form komplain), lalu tekan `Escape` dengan cepat (pastikan 0 error di console).

### Skenario 1.4 — Pembeli Tamu Lacak Pesanan (`/track`) & Pembatalan
1. Buka `/track` tanpa login, masukkan nomor WA pemesanan, kirim OTP, verifikasi kode, dan pastikan riwayat pesanan + resi muncul.
2. Pada pesanan `PENDING_PAYMENT`, uji tombol **Batalkan pesanan ini** → konfirmasi → pastikan status menjadi `CANCELLED` dan kuota voucher/stok kembali.

---

## BAGIAN B — POV 2: TIM INTERNAL (ADMIN, PRODUKSI, & KURIR)

### Skenario 2.1 — Admin Toko (`/admin`, `/admin/orders`, `/admin/customers`)
1. Login sebagai `ADMIN` / `SUPER_ADMIN` (uji juga RBAC: login sebagai `CUSTOMER` mencoba membuka `/admin` harus ditolak).
2. Di `/admin`: cek 4 kartu metrik utama (omzet, pesanan aktif, antrean cetak, stok menipis) sinkron dengan data nyata di Turso DB.
3. Di `/admin/orders`:
   - Temukan pesanan kustom `DESIGN_REVIEW` → buka detail → **Setujui (ACC)** sehingga status naik ke `PENDING_PAYMENT`, atau uji **Tolak** dengan alasan yang jelas.
   - Tekan `Ctrl+K` (`AdminCommandBar`) → cari nomor order (`KK-...`) dan nama menu (`/admin/shipping`) → pastikan navigasi cepat berjalan.
4. Di `/admin/customers`:
   - Pastikan Avatar SVG pelanggan, badge hijau **`WA`**, dan badge biru **`Setuju`** sinkron seketika dengan aksi user di Skenario 1.3.
   - Uji filter **`WA Terverifikasi`**, **`Sudah Setuju`**, dan **`Belum Verifikasi`**, serta tombol ekspor **Excel / CSV**.

### Skenario 2.2 — Katalog Toko, Kupon, & Ongkir (`/admin/distro-catalog`, `/admin/coupons`, `/admin/shipping`)
1. Tambah/edit 1 produk ready-stock di `/admin/distro-catalog` (termasuk stok per ukuran S–XXL dan opsional tautan marketplace seperti Shopee) → cek tampil langsung di etalase publik.
2. Buat 1 kupon promo uji coba di `/admin/coupons` → pakai di checkout pembeli → pastikan kuota berkurang 1 dan kembali 1 bila dibatalkan.
3. Cek tarif zona pengiriman di `/admin/shipping` (`PICKUP` Rp 0, `FREE_MAKASSAR` Rp 0, Luar Kota sesuai zona/flat Rp 25.000) dan pastikan kalkulasi server checkout menolak manipulasi ongkir dari browser.

### Skenario 2.3 — Staf Produksi & Kurir (`/admin/production`, `/admin/gang-sheet`, `/admin/deliveries`)
1. Login sebagai `PRODUCTION_STAFF` → pastikan otomatis diarahkan ke `/admin/production` dan **tidak bisa** mengakses `/admin/settings` atau `/admin/laporan`.
2. Di `/admin/production`: buka SPK pesanan lunas, cek ukuran cetak cm, unduh master print, pindahkan status Kanban bertahap: `Antrean` → `Dicetak & Dipress` → `Quality Check` → `Siap Kirim`.
3. Cetak/buka **Job Ticket** (`/admin/orders/[id]/job-ticket`) dan uji penyusunan layout di `/admin/gang-sheet`.
4. Login sebagai `COURIER` → buka `/admin/deliveries` → uji input nomor resi / klik navigasi peta & tombol WhatsApp pelanggan → tandai `SHIPPED` hingga `DELIVERED` / `COMPLETED`.

---

## BAGIAN C — POV 3: SISTEM EKSTERNAL, KEAMANAN, & INFRASTRUKTUR

### Skenario 3.1 — Integrasi iPaymu End-to-End & Kesiapan Verifikasi Merchant
- [ ] **Environment Production:** `IPAYMU_ENV="production"`, `IPAYMU_VA`, dan `IPAYMU_API_KEY` terpasang benar di Cloudflare Workers (`wrangler secret`).
- [ ] **Webhook iPaymu (`/api/webhooks/ipaymu`):**
  - Uji webhook valid dengan `X-Signature` HMAC-SHA256 sesuai dokumentasi iPaymu → status order berubah ke `PAYMENT_CONFIRMED` & `Payment` menjadi `SETTLEMENT` + auto-create `ProductionTask`.
  - Uji replay webhook (kirim 2x) → idempoten (tidak membuat SPK ganda).
  - Uji signature palsu / nominal tidak cocok → ditolak (`401`/`400`, fail-closed).
- [ ] **Syarat Lolos Review Tim iPaymu (Checklist Ketat Anti-Tolak):**
  1. **Deploy Versi Terbaru:** Website publik `https://kaoskami.biz.id` sudah di-deploy (`npm run deploy`), `200 OK` tanpa halaman 404/500.
  2. **Etalase Aktif + 9 Produk Shopee Official (`https://shopee.co.id/kaos_kami`):** Minimal 9 produk ready-stock aktif (Rp 79.000 – Rp 110.000, ukuran M–XXL/XXXL/4XL + tombol **"Beli di Shopee ↗"** & **"+ Keranjang"**) tampil langsung di `/` dan `/catalog` tanpa tertahan antrean `DESIGN_REVIEW`.
  3. **2 Pilihan Kanal iPaymu Terlihat Jelas di Checkout (`CheckoutModal`):**
     - **QRIS Instan (Langsung):** `POST /api/checkout` (`paymentMode: "qris"`) → `POST /api/v2/payment/direct` memunculkan QRIS resmi BI + tombol **"Bayar via Halaman Resmi iPaymu"** (`paymentUrl`) di `DirectQrisModal`.
     - **Halaman Resmi iPaymu (VA Bank / E-Wallet / QRIS):** `POST /api/checkout` (`paymentMode: "redirect"`) → `POST /api/v2/payment` mengarahkan langsung reviewer ke halaman pembayaran resmi `my.ipaymu.com`.
  4. **Checkout Tamu Bebas Hambatan:** Pembelian produk ready-stock katalog di `POST /api/checkout` otomatis melewati kewajiban OTP WA (`isAllCatalogReadyStock === true`). Jika reviewer iPaymu memakai browser otomatis / VPN yang terblokir Turnstile saat masa peninjauan berlangsung, siapkan kill-switch sementara `TURNSTILE_ENFORCE="false"` & `CHECKOUT_OTP_REQUIRED="false"` lalu kembalikan ke aktif (`"true"`) segera setelah akun iPaymu disetujui.
  5. **Halaman Legalitas Publik:** `/terms`, `/refund`, `/privacy`, dan `/contact` aktif (`200 OK`) dan mencantumkan identitas Kaos Kami Makassar, kontak WhatsApp `62882020685076`, serta pemrosesan pembayaran iPaymu.

### Skenario 3.2 — Cloudflare R2, Fonnte OTP, Turso DB, & Cron
- [ ] Buka `GET https://kaoskami.biz.id/api/health` → verifikasi `db.ok === true`, `ratelimit.ok === true` (`note: "memory+kv"`), dan `r2.ok === true` (`note: "binding"` via native `R2_ASSETS` Cloudflare Workers binding).
- [ ] Uji upload decal > 100 KB ke `/api/upload/r2` → file tersimpan di bucket `kaos-kami-assets` dan dapat dimuat kembali via HTTPS.
- [ ] Uji OTP Fonnte pada nomor HP nyata → pesan WhatsApp masuk dalam < 15 detik; jika API Fonnte dimatikan/gagal, checkout ready-stock tetap 100% berhasil dan fallback tombol manual `wa.me` tersedia di invoice.
- [ ] Aktifkan dan uji manual `GET/POST /api/cron/sweep`, `/api/cron/backup`, dan `/api/cron/shipping-sync` dengan header otorisasi cron, lalu jadwalkan di runner eksternal (`cron-job.org`).

### Skenario 3.3 — Keamanan, Batas Worker 3 MB, & Mobile Capacitor
- [ ] Pastikan ukuran server Worker hasil `npm run deploy` (`opennextjs-cloudflare`) berada di bawah batas 3 MB Cloudflare Workers Free/Standard.
- [ ] Uji proteksi IDOR: user A tidak boleh membaca/mengubah `Order`, `Design`, atau `Address` milik user B (harus `403`/`404`).
- [ ] Uji manipulasi harga/ongkir: kirim harga palsu dari client ke `POST /api/checkout` → server WAJIB menghitung ulang harga varian/ukuran (`sizePrices`) & zona ongkir (`ExpeditionZone`) secara otoritatif.
- [ ] Uji rate limiter login/OTP/checkout terhadap spam berulang (> batas/menit → `429` dengan header `Retry-After`).
- [ ] Sinkronkan & build `kaos-kami-mobile` (`npx cap sync android`) jika ada pembaruan UI user/checkout sebelum rilis APK baru.

---

## BAGIAN D — POV 4: SKALABILITAS RATUSAN–RIBUAN USER & TRANSAKSI CONCURRENT

### Skenario 4.1 — Edge Caching & Efisiensi Read Turso
- [ ] Uji `GET /api/catalog/variants` (tanpa `?fresh=1`) → pastikan response memuat header `Cache-Control: public, max-age=15, s-maxage=45, stale-while-revalidate=120` sehingga 1.000+ pengunjung bersamaan di `/` dan `/catalog` dilayani Cloudflare Edge tanpa membanjiri Turso DB.
- [ ] Pastikan `StoreShowcaseSection` (homepage) dan `CatalogClient` (`/catalog`) tidak lagi memakai query cache-busting `?t=Date.now()` saat memuat etalase publik.

### Skenario 4.2 — Konkurensi Checkout, Stok Race-Condition, & Atomic Batch
- [ ] Simulasikan pembelian bersamaan untuk produk Shopee dengan stok terbatas (mis. stok `S: 1` pada *Lost Kitten Hitam*) → order ke-1 berhasil, order ke-2 mendapatkan HTTP `409 Conflict` (`in-flight check`) atau gagal stok secara aman tanpa minus (`oversell`).
- [ ] Uji `Idempotency-Key` pada `POST /api/checkout`: klik bayar 2x cepat dalam 1 detik dengan kunci sama hanya menghasilkan **1 Order & 1 Payment**, bukan transaksi ganda.
- [ ] Verifikasi `confirmOrderPaid` & `recordLatePayment` menulis `OrderStatusEvent` + `ProductionTask` + update stok dalam `db.batch()` dengan `withBusyRetry` agar aman dari `SQLITE_BUSY` pada beban tulis tinggi.

### Skenario 4.3 — Sinkronisasi Katalog Shopee (9 Produk Aktif)
- [ ] Verifikasi seluruh **9 produk Shopee** (`catprod_shopee_*`) tampil lengkap di `/` (marquee showcase), `/catalog`, detail modal (`ProductDetailModal`), dan `/admin/distro-catalog` dengan gambar lokal `/products/shopee/*.jpg` (HTTP `200`, bebas blokir CDN eksternal).
- [ ] Uji tombol **Beli di Shopee ↗** pada kartu & detail modal → membuka tab baru ke `https://shopee.co.id/product/140976341/<KodeProduk>` yang valid.
- [ ] Uji variasi harga per ukuran Shopee (contoh: `M/L/XL Rp 79.000` vs `XXL Rp 84.900`, serta `XXXL Rp 105.000` & `4XL Rp 110.000` pada seri *Skizo / Depresi*) → harga kartu, modal, keranjang (`fetchServerPriceMap`), dan `POST /api/checkout` harus 100% sinkron.
