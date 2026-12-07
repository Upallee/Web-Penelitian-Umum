# Panduan Deploy AgroNote ke Publik (Web/PWA, Server, Google Cloud Console, & Android APK)

Aplikasi ini terdiri dari 2 bagian yang perlu di-deploy agar bisa digunakan oleh peneliti di mana saja:
1. **Frontend Web / PWA (`app/`)** → dibuka di browser Android, iPhone Safari (*Add to Home Screen*), sekaligus menjadi sumber aset untuk **Android APK**.
2. **Backend Server (`server/`)** → melayani penghitungan pengguna aktif (`/admin`), Bank Template Parameter komunitas, dan Kode Kolaborasi Tim (`AGRO-XXXX`).

> Catatan: **Data pengamatan & proyek penelitian pengguna TIDAK disimpan di server Anda.** Semuanya tersimpan di perangkat masing-masing pengguna (IndexedDB) + opsi backup ke Google Drive pribadi pengguna. Jadi beban server & database Anda sangat ringan dan murah.

---

## 1. Setup Database Turso & Backend Render.com (`server/`)

Backend sudah menggunakan driver **`@libsql/client`**, sehingga saat development di laptop memakai file lokal (`file:./data/agronote.db`), dan saat di-deploy ke **Render.com (Free Tier)** langsung tersambung ke **Turso Database** di cloud tanpa takut data hilang saat server tidur/restart.

### Langkah A — Buat Database di Turso (Gratis)
1. Buka [turso.tech](https://turso.tech/) dan login (bisa pakai akun GitHub).
2. Klik **Create Database**, beri nama misal `agronote-db`, pilih region terdekat (misal Singapore `sin`).
3. Setelah jadi, klik **Connect / Create Token** dan salin 2 nilai ini:
   - **`TURSO_DATABASE_URL`** (format: `libsql://agronote-db-xxxx.turso.io`)
   - **`TURSO_AUTH_TOKEN`** (token panjang JWT dari Turso)

### Langkah B — Deploy `server/` ke Render.com (Gratis)
1. Push repository Anda ke GitHub terlebih dahulu (lihat Bagian 4 di bawah).
2. Buka [dashboard.render.com](https://dashboard.render.com/) → **New + → Web Service** (atau **Blueprint** jika ingin membaca file [render.yaml](render.yaml) otomatis).
3. Pilih repository GitHub Anda, lalu isi pengaturan berikut:
   - **Root Directory**: `server`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: `Free`
4. Masuk ke bagian **Environment Variables** dan tambahkan:
   - `TURSO_DATABASE_URL` = URL `libsql://...` dari Turso
   - `TURSO_AUTH_TOKEN` = Token dari Turso
   - `JWT_SECRET` = string acak panjang (bebas)
   - `ADMIN_KEY` = password untuk membuka halaman admin Anda
   - `NODE_VERSION` = `24`
5. Klik **Create Web Service**. Tunggu hingga status menjadi **Live**, lalu catat URL-nya, misal: `https://agronote-server.onrender.com`.

> Catatan Render Free Tier: server akan tidur otomatis jika tidak ada request selama 15 menit dan butuh ~20-40 detik untuk bangun saat pertama kali diakses. Karena data user & pengamatan utama ada di HP, hal ini tidak mengganggu pencatatan di lahan; server hanya aktif saat user membuka Bank Template, login, atau sinkron tim.

Setelah server live, buka `https://agronote-server.onrender.com/admin` dan masukkan `ADMIN_KEY` untuk melihat jumlah pengguna dan template komunitas.

---

## 2. Setup Google Cloud Console (Untuk Login Google & Backup Google Drive)

Agar tombol **"Masuk dengan Google"** di aplikasi bisa langsung memunculkan popup pilih akun Google & izin Google Drive:

1. Buka [Google Cloud Console](https://console.cloud.google.com/) dan login dengan akun Google Anda.
2. Klik **Select a project → New Project** → beri nama misal `AgroNote` → **Create**.
3. **Aktifkan Google Drive API**:
   - Buka menu **APIs & Services → Library**.
   - Cari **Google Drive API** → klik **Enable**.
4. **Atur OAuth Consent Screen**:
   - Buka **Google Auth Platform / OAuth consent screen**.
   - Pilih **External** → isi:
     - App name: `AgroNote`
     - User support email & Developer contact email: email Anda.
   - Pada bagian **Scopes**, tambahkan:
     - `https://www.googleapis.com/auth/drive.file`
     - `https://www.googleapis.com/auth/userinfo.profile`
     - `https://www.googleapis.com/auth/userinfo.email`
   - Pada tahap testing awal, tambahkan email Anda/tim di **Test users**. Jika sudah siap dipakai umum tanpa batas 100 tester, klik **Publish App** (dan lengkapi verifikasi jika diminta Google karena memakai scope `drive.file`).
5. **Buat OAuth Client ID**:
   - Buka **Credentials → Create Credentials → OAuth client ID**.
   - Application type: pilih **Web application**.
   - Name: `AgroNote Web & PWA`.
   - **Authorized JavaScript origins** (WAJIB diisi persis tanpa garis miring `/` di akhir):
     - Untuk testing lokal: `http://localhost:5173`
     - Untuk domain web Anda (Netlify): `https://nama-site-anda.netlify.app`
     - Untuk Capacitor Android (`androidScheme: 'https'`): `https://localhost`
   - **Authorised redirect URIs** (WAJIB agar login Google tidak berhenti di `/transform`):
     - `http://localhost:5173/oauth-bridge.html`
     - `https://nama-site-anda.netlify.app/oauth-bridge.html`
     - *(Opsional fallback)* `https://nama-service-anda.onrender.com/oauth-bridge.html`
   - Klik **Create**, lalu salin **Client ID** (`xxxx.apps.googleusercontent.com`).

---

## 3. Hosting Frontend Web / PWA (`app/`)

PWA **wajib berjalan di HTTPS** agar Service Worker (offline + reset cache otomatis) dan Login Google berfungsi di Android & iPhone.

### Pilihan Hosting Frontend Gratis & Cepat:
1. **Vercel** atau **Cloudflare Pages** atau **Netlify** (Direkomendasikan):
   - Hubungkan repo GitHub Anda.
   - Root Directory: `app`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Tambahkan **Environment Variables**:
     - `VITE_SERVER_URL` = `https://api.domainanda.com`
     - `VITE_GOOGLE_CLIENT_ID` = `xxxx.apps.googleusercontent.com`
     - `VITE_GITHUB_REPO` = `username/nama-repo`
   - Deploy! Anda langsung dapat URL HTTPS seperti `https://agronote.vercel.app`.

---

## 4. Upload ke GitHub & Auto-Build APK Android

1. Buat repository baru di GitHub (misal `username/agronote`).
2. Di tab **Settings → Secrets and variables → Actions → Variables** pada repo GitHub Anda, tambahkan **Variables**:
   - `VITE_SERVER_URL` = `https://api.domainanda.com`
   - `VITE_GOOGLE_CLIENT_ID` = `xxxx.apps.googleusercontent.com`
   - `VITE_WEB_APP_URL` = `https://nama-site-anda.netlify.app`
3. **PENTING — Buat Signing Keystore Android (1 kali saja)** agar APK bisa **di-update langsung dari dalam aplikasi** tanpa error *Package conflicts* atau *App not installed*:
   - Jalankan di PowerShell Windows (ganti password sesuai keinginan, simpan keystore ini aman dan JANGAN di-commit ke GitHub):
     ```powershell
     & "C:\Program Files\Java\jdk-21.0.11\bin\keytool.exe" -genkeypair -v -keystore "$env:USERPROFILE\agronote-release.jks" -alias agronote -keyalg RSA -keysize 2048 -validity 10000
     [Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\agronote-release.jks")) | Set-Clipboard
     ```
   - Buka **GitHub Repo → Settings → Secrets and variables → Actions → tab Secrets → New repository secret**, lalu tambahkan 4 Secrets:
     - `ANDROID_KEYSTORE_BASE64` = tempel (Paste) hasil dari clipboard di atas
     - `ANDROID_KEYSTORE_PASSWORD` = password keystore yang Anda masukkan tadi
     - `ANDROID_KEY_ALIAS` = `agronote`
     - `ANDROID_KEY_PASSWORD` = password key (biasanya sama dengan password keystore)
3. Push kode dari folder `d:\Web Penelitian Umum` ke GitHub:
   ```powershell
   cd "d:\Web Penelitian Umum"
   git init
   git add .
   git commit -m "Initial AgroNote release"
   git branch -M main
   git remote add origin https://github.com/username/agronote.git
   git push -u origin main
   ```
4. Untuk menerbitkan file **`.apk`** di **GitHub Releases**:
   ```powershell
   git tag v1.0.0
   git push origin v1.0.0
   ```
   Workflow [build-android.yml](.github/workflows/build-android.yml) akan otomatis membuild PWA + Capacitor Android dan melampirkan `AgroNote-v1.0.0.apk` di halaman **Releases**. Tombol **Download APK** dan pengecekan update di aplikasi otomatis mengambil dari rilis tersebut!

---

## 5. Cara Penggunaan oleh Peneliti Umum
- **Pengguna Android**: bisa mengunduh & memasang file `.apk` langsung dari tombol **Download APK** (atau lewat browser Chrome → *Install App*).
- **Pengguna iPhone (iOS)**: buka URL web di **Safari** → tekan ikon **Bagikan (Share)** → **Tambah ke Layar Utama (Add to Home Screen)**.
- **Update Aplikasi**: saat Anda merilis versi baru di web atau GitHub Releases, pengguna akan menerima pop-up **Update Sekarang / Nanti**. Di web, tombol **Update Sekarang** otomatis membersihkan cache lama tanpa menghapus data penelitian mereka.
