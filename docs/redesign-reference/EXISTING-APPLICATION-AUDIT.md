# Existing Application Audit — AgroNote (Web/PWA & Android)

Dokumen ini merupakan hasil audit menyeluruh (*read-only*) terhadap aplikasi **AgroNote** sebelum dilakukan *full redesign* UI/UX mengacu pada `HTML-DESIGN-ANALYSIS.md`.

> **Aturan Fase 2:** Tidak ada kode, routing, database, maupun API yang diubah pada tahap ini.

---

## 1. Struktur Folder & Arsitektur Aplikasi

AgroNote menggunakan arsitektur **Single Codebase Hybrid (Offline-First PWA + Capacitor Android Native Wrapper)** dengan backend ringan opsional:

```text
d:\Web Penelitian Umum\
├── app/                              # Frontend Web/PWA + Capacitor Android
│   ├── src/
│   │   ├── App.tsx                   # Shell utama, state global, routing tab, lazy modals
│   │   ├── main.tsx                  # Entry point React 19
│   │   ├── index.css                 # Design system CSS & dark mode tokens
│   │   ├── types/research.ts         # Definisi tipe TS (Project, Parameter, Entry, Settings, Session)
│   │   ├── db/dexieDb.ts             # Skema IndexedDB lokal (Dexie)
│   │   ├── data/builtinTemplates.ts  # Katalog template offline (parameter & penelitian)
│   │   ├── pages/                    # 5 halaman utama (Beranda, Input, Rekap, Riwayat, AkunBackup)
│   │   ├── components/               # Reusable UI, form lapangan, & 8 modal
│   │   ├── services/                 # serverApi, googleDriveBackup, autoSyncService, rekapEngine, appUpdater, authSessionHelper, appConfig
│   │   └── utils/                    # designUtils, photoUtils
│   ├── public/                       # Halaman statis & aset PWA (privacy.html, terms.html, download.html, oauth-bridge.html, icons)
│   ├── android/                      # Native Android Capacitor 7 (MainActivity.java, ApkUpdaterPlugin.java, AndroidManifest.xml)
│   ├── tests/rekapAndDesign.test.ts  # Unit tests Vitest (4 passed)
│   └── vite.config.ts                # Konfigurasi Vite + VitePWA + version.json emitter
├── server/                           # Backend Node.js + Express 5 + Turso (@libsql/client)
│   ├── src/
│   │   ├── index.js                  # Entry HTTP server
│   │   ├── app.js                    # Express routes, rate limiter, admin UI (/admin), oauth-bridge fallback
│   │   ├── db.js                     # Koneksi Turso/libSQL & skema 5 tabel
│   │   ├── auth.js                   # scrypt password hashing & HMAC-SHA256 JWT
│   │   └── seed.js                   # Seeder template resmi
│   └── tests/api.test.js             # API tests node:test (4 passed)
├── .github/workflows/build-android.yml
├── vercel.json / netlify.toml / render.yaml
```

### Hubungan Web & Mobile
- **Web/PWA (`https://agronote.my.id` di Vercel):** Disajikan sebagai SPA + PWA (`vite-plugin-pwa`, offline cache Workbox, installable di Windows/Mac/iOS Safari/Android Chrome).
- **Android Native (`id.agronote.app` via Capacitor 7):** Membungkus `app/dist/` ke dalam `BridgeActivity` dengan `androidScheme: 'https'`, ditambah native plugin `ApkUpdaterPlugin.java` dan deep link `id.agronote.app://oauth`.

---

## 2. Inventaris Halaman & Rute

Aplikasi utama menggunakan **state-based tab routing** di `App.tsx` (tanpa React Router URL path) ditambah 4 halaman HTML statis di `app/public/` dan 1 halaman admin di `server/`.

### A. Halaman Inti Aplikasi (`App.tsx`)

| No | Nama Halaman | Navigation Path / Trigger | Tujuan Halaman | Komponen Utama | Fitur & Interaksi | Data Ditampilkan | DB / API | Web vs Mobile |
|---|---|---|---|---|---|---|---|---|
| 1 | **Splash & Auth / Opening Screen** | `!settingsLoaded` atau `!settings.hasSeenOpening` | Autentikasi wajib sebelum masuk aplikasi & persetujuan penyimpanan data | `OpeningScreen.tsx`, `UpdatePromptModal` | 3 mode tab: **Login** (`identifier` + `password` + tombol Google + tautan *Daftar akun*), **Daftar Akun** (`name`, `username`, `email`, `institution`, `password`, `confirmPassword` + tombol Google), **Gabung Tim** (`joinCode` + `memberName`); Modal persetujuan (`consentModal`) wajib centang; tautan `Install App`, `Privacy Policy`, `Terms of Service`. | Form auth, versi aplikasi, modal disclaimer | Server: `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/identify`, `POST /api/collab/rooms/:code/join`; Google OAuth + Drive API; Dexie `settings` | **Web:** Link `Install App` → `/download.html`, Google OAuth redirect ke `/oauth-bridge.html`. **Android:** Tanpa link `Install App` (tampil versi), Google OAuth via `@capacitor/browser` Chrome Custom Tab → deep link `id.agronote.app://oauth`. |
| 2 | **Beranda** | Tab `beranda` (`!activeParam`) | Ringkasan penelitian aktif, umur tanaman (HST), progres kategori, dan denah petak | `BerandaPage.tsx`, `ProjectWizardModal`, `TeamCollabModal` | Switcher proyek aktif + tombol `+ Baru`; tombol `Kamus` (modal notasi faktor), tombol `Tim/Kode`, tombol `Pencatat` (modal pilih/tambah surveyor); input `Tanggal Tanam` (hitung HST real-time); CTA `Mulai Input`; progres bar per kategori; **DENAH PETAK LAPANGAN** (ketuk petak → modal pilih parameter → lompat ke input cepat). Empty state jika belum ada proyek (`Buat Penelitian Pertama` / `Gabung ke Penelitian Rekan`). | Proyek aktif, komoditas, HST, progres %, jumlah entri, layout petak per ulangan & warna completion | Dexie: `projects`, `parameters`, `entries`, `settings`; Server (opsional): `autoSyncService.pullProjectIfCollab`, `fetchResearchTemplates` | Identik secara fungsional; Android mengikuti `safe-area-inset` |
| 3 | **Parameter & Input** | Tab `input` (`!activeParam`) | Mengelola daftar parameter penelitian & membuka form pencatatan | `InputPage.tsx`, `ParameterBankModal`, `ParameterBuilderModal`, `PlantStatusModal`, `ConfirmModal` | Tombol `Bank Template` & `Parameter Baru`; kartu `Status Tanaman (Mati / Sulam)`; daftar parameter dikelompokkan 5 kategori (`Pertumbuhan`, `Fisiologi`, `Tanah & Media`, `Penunjang & Lingkungan`, `Panen & Pasca Panen`) dengan badge progres, tombol Edit, dan Hapus (via `ConfirmModal`). | Daftar parameter, cakupan, satuan, jadwal HST, badge terisi/total, jumlah tanaman mati/sulam | Dexie: `parameters`, `entries`, `plantStatuses`; Server: `GET/POST /api/templates/parameters`, `POST .../use` (fallback `builtinTemplates.ts` saat offline) | Identik |
| 4 | **Form Input Pengamatan Lapangan** | `activeParam && activeProject` (sub-view di tab `input`) | Pencatatan data lapangan cepat per petak/sampel/slot jadwal | `FieldObservationView.tsx` | Tombol `Kembali`; pilih slot jadwal (`HST` / `Slot Harian`); pemilih berjenjang **Ulangan**, **Faktor 1**, **Faktor 2**, **Sampel**; status `Tanaman Mati` (skip input) & shortcut `Tandai Mati/Sulam`; 6 tipe input dinamis (`number` dengan sub-sampel + stepper `+/-` + rata-rata otomatis, `multi_metric`, `category_counts`, `checklist_detail`, `date_hst`, `text`); lampiran foto & catatan; dialog konfirmasi timpa entri; auto-advance ke sampel/perlakuan berikutnya setelah `Simpan & Lanjut`. | Data pengamatan tersimpan/prefill, rata-rata otomatis, peringatan min/max | Dexie: `entries`, `plantStatuses` + `autoSyncService.queueChange()` | **Web:** `<input type="file">` + kompresi canvas (`readFileAsDataUrl`). **Android:** `@capacitor/camera` (`captureNativePhoto`) |
| 5 | **Rekap Data** | Tab `rekap` | Tabulasi otomatis data penelitian & ekspor Excel/TSV | `RekapPage.tsx` | Segmented toggle 2 mode (`Per Ulangan & Rekap` & `Data Mentah`); dropdown pilih parameter & chip slot jadwal; tombol **`Export to Excel`** (`.xlsx` 1 sheet = 1 parameter, jarak 2 kolom, rumus `SUM` & `AVERAGE` asli + sheet `Data_Mentah_Petak` & `Log_Detail_Sampel`); tombol **`Salin`** TSV di header tiap tabel (`Rekap Semua Ulangan`, `Detail U1..Un`, `Data Mentah`). | Tabel rekap semua ulangan, tabel detail per ulangan, tabel data mentah petak | Dexie (read): `projects`, `parameters`, `entries`; `rekapEngine.ts` + dynamic `import('xlsx')` | **Web:** `XLSX.writeFile()` langsung unduh. **Android:** Tulis base64 ke `Directory.Cache` via `@capacitor/filesystem` lalu bagikan via `@capacitor/share` |
| 6 | **Riwayat** | Tab `riwayat` | Melihat, memfilter, mengedit, atau menghapus log pengamatan | `RiwayatPage.tsx`, `ConfirmModal` | Dropdown filter parameter; daftar maksimal 150 entri terbaru urut `updatedAt DESC` beserta nilai, plot, sampel, tanggal, pencatat, catatan, dan thumbnail foto; tombol `Edit` (buka `FieldObservationView` prefilled) & `Hapus` (via `ConfirmModal`). | Log pengamatan tersimpan | Dexie: `entries` (read & delete) | Identik |
| 7 | **Akun & Backup** | Tab `akun` | Manajemen profil/akun, kolaborasi tim, backup/restore, update app, & kelola daftar proyek | `AkunBackupPage.tsx`, `ConfirmModal`, `TeamCollabModal`, `ProjectWizardModal`, `UpdatePromptModal` | Kartu `Profil Peneliti` (status Google / Lokal / Terdaftar, tombol `Keluar`/`Ganti`, atau hubungkan Google Drive); kartu `Kolaborasi Tim Peneliti`; kartu `Backup & Pemulihan Data` (`Ekspor Backup` `.json`, `Impor Backup` merge, toggle `Auto Backup Google Drive`, `Backup ke Drive`, `Pulihkan Drive`); kartu `Versi Aplikasi & Pembaruan` (`Cek Update`, `Download APK`, dan `Reset Cache Browser` khusus Web); kartu `Kelola Daftar Proyek` (Edit & Hapus via `ConfirmModal`). | Profil user, status auto-backup & waktu backup terakhir, versi aplikasi, daftar proyek | Dexie: semua 5 store; Google Drive API; GitHub Releases API; Server: `/api/auth/identify` | **Web:** `Ekspor Backup` via Blob download; tombol `Reset Cache Browser` tampil; `Cek Update` cek `/version.json` & PWA SW. **Android:** `Ekspor Backup` via `Filesystem` + `Share`; tanpa tombol Reset Cache; `Cek Update` & `Download APK` memicu `ApkUpdaterPlugin` in-app downloader & installer |

### B. Halaman Statis & Backend (`app/public/` & `server/`)
- `/download.html`: Halaman distribusi lintas perangkat (auto-fetch APK terbaru GitHub untuk Android + panduan PWA iOS & Windows).
- `/privacy.html`: Kebijakan Privasi lengkap (mencakup kepatuhan Google API Limited Use).
- `/terms.html`: Ketentuan Layanan AgroNote.
- `/oauth-bridge.html`: Jembatan redirect OAuth Google untuk Web (`/` + hash) dan Android (`id.agronote.app://oauth` + hash). *(Juga tersedia fallback di server `/oauth-bridge.html`.)*
- `server/GET /admin`: Dashboard admin statistik pengguna & Bank Template (dilindungi `ADMIN_KEY`).

---

## 3. Inventaris Komponen UI & Reusable Components

- **Modal & Overlay (`app/src/components/`):**
  1. `OpeningScreen.tsx`: Splash screen, form Login / Daftar Akun / Gabung Tim, dan `consentModal` (persetujuan penyimpanan data).
  2. `ProjectWizardModal.tsx`: Buat/edit proyek RAKL 1F/2F, terapkan template penelitian, editor taraf faktor (2 kolom: Kode & Keterangan), stepper ulangan/sampel, editor denah acak/manual.
  3. `ParameterBankModal.tsx`: Pencarian, filter kategori, `Pakai Langsung` / `Custom` / `Buat dari Nol`.
  4. `ParameterBuilderModal.tsx`: Pembuat parameter untuk 6 tipe input + jadwal HST/Slot Harian + opsi foto/catatan (otomatis publish ke Bank Template server).
  5. `PlantStatusModal.tsx`: Form status `Normal`/`Disulam`/`Mati` + **Riwayat Tanaman Mati & Sulam** dengan tombol cepat 1-klik `Sulam`.
  6. `TeamCollabModal.tsx`: Buat kode ruang `AGRO-XXXX`, sinkron manual, atau gabung ruang tim.
  7. `UpdatePromptModal.tsx`: Prompt update PWA Web atau downloader progress bar + installer APK Android.
  8. `ConfirmModal.tsx`: Dialog konfirmasi hapus internal (pengganti `window.confirm`).
  9. `Toast.tsx`: Context provider notifikasi toast (`success`, `warning`, `error`, `info`).

---

## 4. Navigasi, Alur Pengguna, & State Management

- **Navigasi Utama:** Header sticky (`top-bar`) berisi logo, judul tab/parameter aktif, badge status sinkron (`Sinkron...` / `Antre Offline` / `Tersinkron ✓`), badge nama user, dan tombol toggle tema (`Sun`/`Moon`). Di bawah terdapat `bottom-nav` 5 tab dengan tombol tengah `Rekap` berbentuk lingkaran menonjol.
- **State Management:** React state lokal di `AppContent` (`App.tsx`) yang disinkronkan lewat `loadAll()` dari **Dexie (IndexedDB)**, ditambah `ToastContext`, `localStorage` (`agronote_theme`, `agronote_auto_sync_queue_v1`, `agronote_google_token_cache`), dan `sessionStorage`. Tidak menggunakan Redux/Zustand.

---

## 5. Autentikasi, Backend, Turso, & Operasi CRUD

### A. Autentikasi & Otorisasi
- **Password Account (`server/src/auth.js`):** Hash `scryptSync` (16-byte random salt, `timingSafeEqual`) + JWT HS256 (expiry 30 hari). Disimpan di `settings.session` & `settings.localProfile`.
- **Google OAuth 2.0 (`googleDriveBackup.ts`):** Implicit flow (`response_type=token`), scope `drive.file`, `userinfo.profile`, `userinfo.email`. Token di-cache ~58 menit. Tidak ada `refresh_token`.
- **Rate Limiting (`server/src/app.js`):** In-memory rate limiter pada `/api/auth/register`, `/api/auth/login` (30 req/menit), dan `/api/collab/rooms/:code/join|sync` (60 req/menit).

### B. Integrasi Database Turso (`server/src/db.js`)
- Menggunakan `@libsql/client` (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, fallback lokal `file:./data/agronote.db`).
- **5 Tabel:**
  - `users` (`id`, `email`, `username`, `name`, `institution`, `password_hash`, `auth_provider`, `role`, `created_at`, `last_login_at`)
  - `login_events` (`id`, `user_id` FK → `users.id`, `platform`, `app_version`, `created_at`)
  - `parameter_templates` (`id`, `fingerprint` UNIQUE, `name`, `category`, `commodity`, `description`, `schema_json`, `author_id`, `author_name`, `is_official`, `usage_count`, `created_at`, `updated_at`)
  - `research_templates` (`id`, `name`, `commodity`, `design_type`, `description`, `config_json`, `parameters_json`, `author_id`, `author_name`, `is_official`, `usage_count`, `created_at`)
  - `collab_rooms` (`code` PK, `project_id`, `owner_name`, `project_json`, `parameters_json`, `entries_json`, `plant_statuses_json`, `members_json`, `updated_at`)

### C. Operasi CRUD Lengkap
- **Lokal (Dexie IndexedDB `agronote_local_db`):**
  - `projects`: Create/Update (`db.projects.put`), Read (`orderBy('updatedAt')`), Delete transaksional beserta `parameters`, `entries`, `plantStatuses` terkait.
  - `parameters`: Create/Update (`put`), Read (`where('projectId')`), Delete beserta `entries` terkait.
  - `entries`: Create/Update (`put`), Read, Delete by `id`.
  - `plantStatuses`: Create/Update (`put`), Read.
  - `settings`: Read/Update record tunggal `'global'`.
- **Remote (Express → Turso):**
  - `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/identify`
  - `GET /api/templates/parameters`, `POST /api/templates/parameters` (deduplikasi by `fingerprint`), `POST /api/templates/parameters/:id/use`
  - `GET /api/templates/researches`, `POST /api/templates/researches`, `POST /api/templates/researches/:id/use`
  - `POST /api/collab/rooms`, `POST /api/collab/rooms/:code/join`, `POST /api/collab/rooms/:code/sync` (merge berdasarkan `id` & `updatedAt`)

---

## 6. Pengelolaan File, Integrasi Pihak Ketiga, & Fitur Khusus Platform

- **Upload & Pengelolaan File:**
  - Foto lapangan dikompresi (`maxWidth = 1280`, JPEG `0.72` di `photoUtils.ts`) menjadi Base64 `dataUrl` dan disimpan di `ObservationEntry.photoDataUrl`.
  - Ekspor `.xlsx` (`rekapEngine.ts` + dynamic `xlsx`), ekspor/impor `.json` (`googleDriveBackup.ts`), dan upload/download `AgroNote_AutoBackup.json` di Google Drive (dilengkapi proteksi anti-timpa bila lokal kosong).
- **Integrasi Pihak Ketiga:** Google OAuth 2.0 & Drive API v3, GitHub Releases API (`api.github.com/repos/.../releases/latest`), Turso libSQL, Google Fonts.
- **Fitur Khusus Web vs Mobile (Android):**
  - **Khusus Web/PWA:** `vite-plugin-pwa` Service Worker (`registerSW`), cek update `/version.json`, tombol `Reset Cache Browser & Muat Versi Baru`, tombol `Install App` → `/download.html`, ekspor file via `<a download>` Blob.
  - **Khusus Mobile Android:** Capacitor 7 (`@capacitor/app`, `browser`, `camera`, `filesystem`, `share`), `ApkUpdaterPlugin.java` (unduh APK ber-progress + `FileProvider` install intent + izin `REQUEST_INSTALL_PACKAGES`), Chrome Custom Tab OAuth + deep link `id.agronote.app://oauth`.
