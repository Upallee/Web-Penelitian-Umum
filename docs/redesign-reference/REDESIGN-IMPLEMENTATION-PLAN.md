# Redesign Implementation Plan — AgroNote 2026 Bento UI

Dokumen ini memetakan seluruh sistem desain baru dari [HTML-DESIGN-ANALYSIS.md](file:///d:/Web%20Penelitian%20Umum/HTML-DESIGN-ANALYSIS.md) ke aplikasi Web/PWA dan Mobile Android yang diaudit dalam [EXISTING-APPLICATION-AUDIT.md](file:///d:/Web%20Penelitian%20Umum/docs/redesign-reference/EXISTING-APPLICATION-AUDIT.md).

> **Status:** Fase 3 (Perencanaan). Belum ada kode yang diimplementasikan.

---

## 1. Design System Terpusat (`app/index.html` & `app/src/index.css`)

### A. Color Tokens
- **Light (`:root`):** `--bg: #F3F4EE`, `--bg-ambient` (radial hijau `0.08` & emas `0.08`), `--surface: #FFFFFF`, `--surface-elevated: #FAFBF8`, `--surface-muted: #ECEEE7`, `--ink: #18201A`, `--ink-soft: #566258`, `--ink-faint: #849086`, `--forest: #2C4A2E`, `--leaf: #3F7D4A`, `--leaf-bright: #34D399`, `--leaf-soft: rgba(63,125,74,0.11)`, `--gold: #B8862F`, `--gold-soft: rgba(184,134,47,0.13)`, `--rust: #C24E36`, `--rust-soft: rgba(194,78,54,0.11)`, `--hero-bg: linear-gradient(135deg, #213A23 0%, #2C4A2E 52%, #192E1B 100%)`, `--border: #E2E5DA`, `--border-strong: #CBD0C0`, `--topbar-bg: rgba(243,244,238,0.82)`, `--dock-bg: rgba(255,255,255,0.88)`.
- **Dark (`[data-theme="dark"]`):** `--bg: #0E120F`, `--surface: #161C17`, `--surface-elevated: #1C241E`, `--surface-muted: #212A22`, `--ink: #EDF2EE`, `--ink-soft: #9CA99E`, `--ink-faint: #677569`, `--leaf: #4B9E5C`, `--gold: #DFAA4E`, `--rust: #EA7A61`, `--border: #283129`, `--border-strong: #39463B`, `--topbar-bg: rgba(14,18,15,0.82)`, `--dock-bg: rgba(22,28,23,0.88)`.
- **Kompatibilitas Alias:** Pertahankan alias token lama (`--line`, `--line-strong`, `--leaf-dark`, `--leaf-light`, `--grain`, `--grain-light`, `--sky`, `--sky-light`, `--soil`, `--soil-light`) memetakan ke token baru agar komponen yang belum sempat disentuh tetap konsisten.

### B. Typography Tokens
- **Font:** Google Fonts `Plus Jakarta Sans` (400, 500, 600, 700, 800) untuk `--font-sans` dan `JetBrains Mono` (400, 500, 600, 700) untuk `--font-mono` (`font-variant-numeric: tabular-nums`).
- **Skala:** Hero Display `46px` (`-0.04em`), Heading `18–21px` (`800`), Body `14.5px`, Label `12.5px` (`700`), Hint `11.5px`, Eyebrow & Table Header `11px` (`800`, uppercase, `0.08em`), Dock `10.5px`.

### C. Spacing, Radius, & Shadows
- **Container:** `.app-shell` `max-width: 760px`, `padding-bottom: calc(108px + env(safe-area-inset-bottom))`; `.page-container` `padding: 15px 16px`, `gap: 13px`.
- **Radius:** `--radius-sm: 12px`, `--radius-md: 16px`, `--radius-lg: 20px`, `--radius-xl: 24px`, `--radius-pill: 999px`, modal sheet top `26px`.
- **Shadows:** `--shadow-sm`, `--shadow-card`, `--shadow-hero`, `--shadow-dock`.

### D. Component Variants, Iconography, & Interaction States
- **Buttons:** `.btn--primary`, `.btn--white`, `.btn--glass`, `.btn--secondary`, `.btn--soft`, `.btn--rust`, `.pill-btn`, `.icon-btn`.
- **Controls:** `.segmented` (2 & 3 kolom), `.chip` & `.chip--mono`, `.stepper-row`, `.check-row`, `.cat-row`.
- **Iconography:** Brand mark SVG custom pada header & auth; ikon UI menggunakan `lucide-react` (`strokeWidth={1.85}`) agar selaras dengan SVG referensi.
- **Interaction States & Motion:** `--spring: cubic-bezier(0.22, 1, 0.36, 1)`, `screenIn`, `fadeUpSpring` staggered, `popSpring` untuk toast, `iconBounce` untuk dock aktif, `pulseRing` pada `.sync-dot`, `heroShimmer` pada Hero Bento, dan tactile press `scale(0.92–0.985)`.
- **Responsive Breakpoints:**
  - `<= 440px`: sembunyikan `.sync-text` pada `.sync-pill`, compact dock padding.
  - `>= 640px`: modal sheet terpusat (`border-radius: 26px`, `margin-bottom: 24px`) atau tetap rapi di tengah layar.
  - `>= 760px`: shell terpusat `760px` dengan `scrollbar-gutter: stable` agar posisi tidak bergeser di laptop.

---

## 2. Component Mapping

| Kategori | Komponen | Rencana Tindakan |
|---|---|---|
| **Gunakan Kembali & Refactor Token** | `Toast.tsx`, `ConfirmModal.tsx` | Pertahankan logika & props; perbarui styling menjadi pill toast gelap/kontras (`popSpring`) dan modal bottom-sheet radius `26px`. |
| **Modifikasi Tampilan (Skin + Struktur Bento)** | `OpeningScreen.tsx`, `BerandaPage.tsx`, `InputPage.tsx`, `FieldObservationView.tsx`, `RekapPage.tsx`, `RiwayatPage.tsx`, `AkunBackupPage.tsx`, `ProjectWizardModal.tsx`, `ParameterBankModal.tsx`, `ParameterBuilderModal.tsx`, `PlantStatusModal.tsx`, `TeamCollabModal.tsx`, `UpdatePromptModal.tsx` | Terapkan class & layout baru (Hero Bento, SVG progress ring, heatmap denah, segmented controls, sticky-first-column table, categorized settings 2-level, modal-head/body) **tanpa mengubah fungsi CRUD, validasi, OAuth, atau sync**. |
| **Buat Baru (Kecil & Terfokus)** | `BrandMark` (inline SVG kecil di `App.tsx` / `OpeningScreen.tsx`) & `ProgressRing` (SVG ring di `BerandaPage.tsx`) | Diekstrak lokal hanya jika dipakai >1 tempat (sesuai Ponytail). |
| **Pertahankan Utuh (Non-UI)** | `dexieDb.ts`, `rekapEngine.ts`, `googleDriveBackup.ts`, `autoSyncService.ts`, `serverApi.ts`, `authSessionHelper.ts`, `appUpdater.ts`, `designUtils.ts`, `photoUtils.ts`, `server/*`, `android/java/*` | **Tidak disentuh** sama sekali. |

---

## 3. Page Mapping

| Existing Page | Existing Functionality | HTML Reference Counterpart | Proposed New Design | Components Affected | Web Adaptation | Mobile Adaptation | Risk |
|---|---|---|---|---|---|---|---|
| **Splash & Auth (`OpeningScreen.tsx`)** | Login username/email+password, Sign-Up lengkap, Google OAuth, Gabung Tim, `consentModal`, link Privacy/Terms/Install App | `#screen-auth` | Kartu auth bento, `.brand-mark`, `.segmented--3` (Login / Daftar Akun / Gabung Tim), tombol Google berlogo, tautan *"Belum punya akun? Daftar akun"* tetap dipertahankan, `consentModal` memakai gaya `.modal-sheet` baru | `OpeningScreen.tsx` | Link `Install App` → `/download.html`, OAuth redirect | Tanpa `Install App` (tampil versi), OAuth Chrome Custom Tab | **Sedang** (jaga flow OAuth & `consentModal`) |
| **Beranda (`BerandaPage.tsx`)** | Switcher proyek, `+ Baru`, Kamus, Tim/Kode, Pencatat, tanggal tanam & HST, progres kategori, Denah Petak + modal quick input | `#screen-beranda` | **Hero Bento Card** (`.hero-select`, `+ Baru` glass, angka `HST` 46px, **SVG Progress Ring** progres keseluruhan, tombol putih `Mulai Input` & glass kode tim/menu tim), ringkasan progres kategori, **Heatmap Denah Petak** (`repeat(auto-fit, minmax(96px, 1fr))` agar aman untuk >3 ulangan) | `BerandaPage.tsx`, `ProjectWizardModal`, `TeamCollabModal` | Hover card & plot pill | Safe-area & touch target >= 44px | **Rendah** |
| **Parameter & Input (`InputPage.tsx`)** | Bank Template, Parameter Baru, Status Tanaman (Mati/Sulam), daftar parameter per kategori + Edit/Hapus | `#screen-input` | Grid 2 tombol atas, kartu `.card--tap` aksen `rust-soft` untuk Status Tanaman, kartu parameter dengan `.progress-track` linear + tombol Edit/Hapus rapi | `InputPage.tsx`, `ConfirmModal`, `PlantStatusModal` | Hover elevation | Touch card & tombol ikon >= 36px | **Rendah** |
| **Form Pengamatan (`FieldObservationView.tsx`)** | Pilih slot jadwal, ulangan, F1, F2, sampel, tandai mati/sulam, 6 tipe input, foto, catatan, overwrite confirm | `#screen-param-form` | Header `Kembali` + badge cakupan, kartu judul berborder `--leaf`, chip pemilih `.chip--mono`, `.stepper-row` untuk angka & sub-ukur, kartu rata-rata otomatis `--leaf-soft`, textarea & CTA `Simpan & Lanjut` | `FieldObservationView.tsx` | File picker foto | `@capacitor/camera` | **Sedang** (banyak state 6 tipe input) |
| **Rekap Data (`RekapPage.tsx`)** | Segmented 2 mode, pilih parameter & slot HST, `Salin` per tabel (`Semua Ulangan`, `Detail U1..Un`, `Data Mentah`), `Export to Excel` (`.xlsx`) | `#screen-rekap` | `.segmented--2` (`Per Ulangan & Rekap` / `Data Mentah`), tombol `Export to Excel`, tabel `.data-table` dengan **sticky first column** & `.col-hi` pada `Jumlah` & `Rata-rata`, tombol `Salin` di header tiap tabel | `RekapPage.tsx` | Download `.xlsx` | Share `.xlsx` via Capacitor | **Rendah** |
| **Riwayat (`RiwayatPage.tsx`)** | Filter parameter, 150 entri terbaru, thumbnail foto, Edit & Hapus (`ConfirmModal`) | `#screen-riwayat` | Kartu header filter dengan badge total tersimpan, daftar kartu riwayat ringkas bergaya bento dengan badge nilai, thumbnail, serta tombol Edit & Hapus | `RiwayatPage.tsx`, `ConfirmModal` | Sama | Sama | **Rendah** |
| **Akun & Pengaturan (`AkunBackupPage.tsx`)** | Profil Google/Lokal/Terdaftar, keluar, kode tim, backup JSON/Drive, auto-backup, cek update/download APK/reset cache, kelola proyek | `#screen-akun` (**Categorized Menu 2-Level**) | Kartu profil `.avatar-lg` inisial + badge versi, 5 `.cat-row` (*Akun & Profil*, *Kolaborasi Tim*, *Backup & Pemulihan*, *Aplikasi & Pembaruan*, *Kelola Daftar Proyek*), klik membuka sub-panel detail + tombol `Kembali ke Kategori` | `AkunBackupPage.tsx`, `ConfirmModal`, `UpdatePromptModal` | Tampil `Reset Cache Browser` | Downloader & installer APK native | **Sedang** (jaga seluruh kontrol backup & update tetap mudah dijangkau) |
| **Shell & Navigasi (`App.tsx`)** | Sticky top-bar, badge sinkron, badge user, toggle tema, bottom-nav 5 tab | `.top-bar` & `.floating-dock` | Top bar frosted-glass dengan `.brand-mark` SVG, `.sync-pill` berdot animasi, toggle tema; **Floating Frosted-Glass Pill Dock** di bawah dengan `.dock-orb` gradien di tab tengah `Rekap` | `App.tsx`, `index.css` | `scrollbar-gutter: stable`, desktop centered `760px` | `env(safe-area-inset-top/bottom)` pada top bar & dock | **Rendah** |

---

## 4. Platform Adaptation

- **Web (Desktop, Tablet, Mobile Browser):**
  - Container terpusat `max-width: 760px` dengan `scrollbar-gutter: stable` dan latar `--bg-ambient` (`background-attachment: fixed`) sehingga di desktop tampak rapi seperti *focused web-app* tanpa pergeseran scrollbar.
  - Hover state halus pada `.card--tap`, `.cat-row`, dan `.plot-pill`; tabel lebar pada Rekap mendukung scroll horizontal dengan kolom pertama *sticky*.
- **Mobile (Android Capacitor & iOS Safari PWA):**
  - Mobile-first dengan `.floating-dock` berjarak aman dari *gesture bar* (`bottom: calc(14px + env(safe-area-inset-bottom))`) dan `.app-shell` `padding-bottom: calc(108px + env(safe-area-inset-bottom))`.
  - `@media (max-width: 440px)` menyederhanakan `.sync-pill` menjadi dot + ikon ringkas agar judul tetap lega.
  - Tetap mempertahankan cabang native `Capacitor.isNativePlatform()` untuk Kamera, Share, Custom Tab OAuth, dan `ApkUpdaterPlugin`.

---

## 5. File yang Akan Diubah & Urutan Implementasi

1. **Tahap 1 — Fondasi Design System (Risiko Rendah):**
   - `app/index.html` (muat font `Plus Jakarta Sans` & `JetBrains Mono`)
   - `app/src/index.css` (token warna Light/Dark, layout, bento card, hero, dock, tabel sticky, animasi spring)
2. **Tahap 2 — Shell, Navigasi, & Komponen Dasar (Risiko Rendah):**
   - `app/src/App.tsx` (`.top-bar`, `.brand-mark`, `.sync-pill`, `.floating-dock` + `.dock-orb`)
   - `app/src/components/Toast.tsx` & `app/src/components/ConfirmModal.tsx`
3. **Tahap 3 — Halaman Utama (Risiko Rendah–Sedang):**
   - `app/src/pages/BerandaPage.tsx` (Hero Bento, SVG progress ring, heatmap denah, modal kamus/surveyor/quick-plot)
   - `app/src/pages/InputPage.tsx`, `app/src/pages/RekapPage.tsx`, `app/src/pages/RiwayatPage.tsx`
   - `app/src/pages/AkunBackupPage.tsx` (menu kategori 2-level + sub-panel detail)
4. **Tahap 4 — Auth & Modal Fungsional (Risiko Sedang):**
   - `app/src/components/OpeningScreen.tsx`
   - `app/src/components/FieldObservationView.tsx`
   - `app/src/components/ProjectWizardModal.tsx`, `ParameterBankModal.tsx`, `ParameterBuilderModal.tsx`, `PlantStatusModal.tsx`, `TeamCollabModal.tsx`, `UpdatePromptModal.tsx`
5. **Tahap 5 — Pengujian & Sinkronisasi:**
   - `server` & `app` unit tests, `npm run build`, `npx cap sync android`, dan verifikasi visual/interaksi via Playwright (light/dark, desktop & mobile viewport).

---

## 6. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Benturan class CSS lama vs baru | Layout modal atau form bergeser | Terapkan token & class baru bertahap; pertahankan alias variabel lama selama transisi. |
| Heatmap `.heatmap-grid` kaku di 3 kolom | Proyek dengan 4+ ulangan terpotong/sempit | Gunakan `grid-template-columns: repeat(auto-fit, minmax(96px, 1fr))` dengan batas maksimum rapi. |
| Perubahan DOM di `OpeningScreen` atau `AkunBackupPage` memutus handler OAuth / Backup | Login Google atau restore gagal | Pertahankan seluruh props, callback, dan `consentModal` tetap persis seperti alur yang sudah teruji. |
| `backdrop-filter` berat di WebView Android lawas | Scroll terasa patah | Gunakan blur moderat hanya pada `top-bar` & `floating-dock`, bukan di setiap kartu list. |

---

## 7. Testing Strategy

1. **Unit Tests:** `cd server && npm test` (4/4) dan `cd app && npm test` (4/4) untuk memastikan logika rekap, desain, dan API tidak terganggu.
2. **Build & Native Sync:** `cd app && npm run build` (`tsc -b && vite build`) + `npx cap sync android` (tanpa error TypeScript & ukuran bundle terjaga).
3. **Playwright E2E Verification (`playwright-cli`):**
   - Render halaman Auth (Login / Daftar Akun / Gabung Tim) di viewport desktop & mobile.
   - Uji toggle Light/Dark Mode.
   - Uji navigasi Floating Dock antar 5 tab, sub-panel Kategori di Akun, serta buka/tutup modal-modal utama tanpa overflow horizontal.
