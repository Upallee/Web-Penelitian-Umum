# AgroNote — Aplikasi Pencatatan Penelitian Agroteknologi (PWA + Android APK)

AgroNote dirancang untuk peneliti agroteknologi umum (semua komoditas dan rancangan RAKL 1 Faktor maupun Faktorial 2 Faktor) dengan prinsip:
- **Opening & Pilihan Masuk Fleksibel**:
  - **Akun Lokal** (simpan langsung di HP tanpa email/password).
  - **Login via Google** (otomatis mengecek & memulihkan save data proyek dari Google Drive akun Google Anda).
  - **Gabung ke Peneliti / Tim** (masukkan kode proyek mis. `AGRO-7K4M` + nama rekan agar langsung terhubung dan sinkron dengan peneliti utama).
- **100% Data Milik Pengguna**: seluruh proyek, denah petak, entri pengamatan, dan foto tersimpan secara *offline-first* di IndexedDB perangkat, dengan dukungan **Ekspor/Impor JSON**, **Ekspor Excel (.xlsx)**, dan **Backup/Restore Google Drive**.
- **Deteksi Update & Reset Cache Otomatis**:
  - Di **Web / PWA (termasuk iPhone Safari)**, saat versi baru tersedia muncul pilihan **"Update Sekarang"** atau **"Nanti"**; memilih *Update Sekarang* akan mereset cache browser secara otomatis tanpa menghapus data penelitian Anda.
  - Di **Android APK**, aplikasi mengecek rilis terbaru di **GitHub Releases** dan menyediakan tombol **Download APK**.
- **Server Ringan Developer (`server/`)**: mencatat user login, menyediakan **Bank Template Parameter Komunitas**, dan memfasilitasi **Kode Kolaborasi Tim (`collab_rooms`)**.

---

## 1. Menjalankan Server (`server/`)

```bash
cd server
npm install
npm start
```
- API berjalan di `http://localhost:4000` (SQLite otomatis dibuat di `server/data/agronote.db`).
- Dashboard admin tersedia di `http://localhost:4000/admin` (default dev `ADMIN_KEY`: `agronote-admin-dev`).

## 2. Menjalankan Aplikasi Web / PWA (`app/`)

```bash
cd app
npm install
npm run dev
```
Build produksi PWA (menghasilkan `dist/sw.js` dan `dist/version.json`):
```bash
npm run build
```

## 3. Build APK Otomatis di GitHub

Repo ini sudah dilengkapi workflow [build-android.yml](.github/workflows/build-android.yml). Setelah mengunggah repo ke GitHub:
1. Isi `DEFAULT_GITHUB_REPO` di `app/src/services/appUpdater.ts` (atau isi di tab **Akun -> Repository GitHub**) dengan `username/nama-repo`.
2. Buat tag rilis (misal `git tag v1.0.0 && git push origin v1.0.0`) atau jalankan workflow secara manual di tab **Actions**.
3. File `.apk` otomatis terbit di halaman **GitHub Releases** dan bisa langsung diunduh dari tombol **Download APK** di aplikasi.

Untuk **iPhone (iOS)**, buka URL PWA di **Safari** lalu pilih **Bagikan (Share) → Tambah ke Layar Utama (Add to Home Screen)**.
