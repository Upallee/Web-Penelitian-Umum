# HTML Design Reference Analysis — AgroNote 2026 Bento UI Redesign

Dokumen ini merupakan hasil analisis menyeluruh terhadap file referensi desain **[agronote_2026_bento_ui_redesign.html](file:///d:/Web%20Penelitian%20Umum/ui-preview/agronote_2026_bento_ui_redesign.html)** (1.612 baris) sebagai acuan *full redesign* UI/UX aplikasi Web/PWA & Android AgroNote.

> **Status Tahap:** Fase 1 (Analisis Read-Only). Tidak ada kode aplikasi, database, atau API yang diubah pada tahap ini. Seluruh interaksi JS di dalam file referensi merupakan *mock/prototype* statis dan belum terhubung ke IndexedDB maupun backend Turso/Express.

---

## 1. Design Direction & Karakter Visual

- **Arah Desain (*Design Direction*):** **Organic Precision Bento** — memadukan estetika kartu *bento* modern dengan nuansa agronomi (*forest green*, *warm off-white*, *emerald*, *gold*) dan presisi data ilmiah (`tabular-nums` monospace).
- **Karakter Visual Utama:**
  - **Atmospheric Depth & Frosted Glass:** Latar belakang menggunakan *radial ambient gradients* lembut (`--bg-ambient`) serta efek `backdrop-filter: blur(18px–20px)` pada `top-bar` dan `floating-dock`.
  - **Hero Bento Card yang Kuat:** Halaman Beranda dibuka dengan kartu hero gelap bergradien (`--hero-bg`) lengkap dengan tekstur grid halus (`26px × 26px`), efek kilau periodik (`heroShimmer`), angka `HST` besar (`46px`), dan cincin progres SVG (`92px`).
  - **Squircle & Pill Geometry:** Sudut membulat besar pada kartu (`20px–24px`), kontrol input/tombol (`12px–13px`), serta *pill* penuh (`999px`) untuk chip, badge, toast, dan dock mengambang.
  - **Mobile-First Single Column (`max-width: 760px`):** Terfokus pada ergonomi satu tangan di lapangan dengan *floating dock* mengambang di bawah.
  - **Dual Theme (Light & Dark):** Dukungan penuh mode terang dan gelap via `[data-theme="dark"]` dengan transisi warna halus (`0.25s`).

---

## 2. Color Palette

### Mode Terang (`:root`)
| Token | Nilai | Penggunaan |
|---|---|---|
| `--bg` | `#F3F4EE` | Latar belakang utama kanvas |
| `--bg-ambient` | `radial-gradient(...)` hijau `0.08` & emas `0.08` | Pencahayaan atmosfer latar |
| `--surface` | `#FFFFFF` | Permukaan kartu utama, modal head, dock |
| `--surface-elevated` | `#FAFBF8` | Input, `.factor-box`, `.rep-col` |
| `--surface-muted` | `#ECEEE7` | Segmented control track, header tabel, tombol soft |
| `--ink` | `#18201A` | Teks utama & judul |
| `--ink-soft` | `#566258` | Teks sekunder, label hint, eyebrow |
| `--ink-faint` | `#849086` | Teks tersier |
| `--forest` | `#2C4A2E` | Tombol primary, aksen utama |
| `--leaf` | `#3F7D4A` | Aksen aktif, chip aktif, focus border, link |
| `--leaf-bright` | `#34D399` | Ring progress fill, ikon toast sukses, aksen hero |
| `--leaf-soft` | `rgba(63, 125, 74, 0.11)` | Background badge hijau, plot selesai, sync pill |
| `--gold` | `#B8862F` | Status parsial, kategori tim/proyek |
| `--gold-soft` | `rgba(184, 134, 47, 0.13)` | Background badge/plot parsial |
| `--rust` | `#C24E36` | Aksi destruktif (hapus, mati/sulam) |
| `--rust-soft` | `rgba(194, 78, 54, 0.11)` | Card Status Tanaman, tombol `.btn--rust` |
| `--hero-bg` | `linear-gradient(135deg, #213A23 0%, #2C4A2E 52%, #192E1B 100%)` | Hero Bento Card & Orb tengah dock |
| `--border` / `--border-strong` | `#E2E5DA` / `#CBD0C0` | Garis tepi kartu, input, tabel |

### Mode Gelap (`[data-theme="dark"]`)
| Token | Nilai | Perubahan Utama |
|---|---|---|
| `--bg` | `#0E120F` | Latar gelap bernuansa hutan malam |
| `--surface` / `--surface-elevated` / `--surface-muted` | `#161C17` / `#1C241E` / `#212A22` | Hierarki elevasi permukaan |
| `--ink` / `--ink-soft` / `--ink-faint` | `#EDF2EE` / `#9CA99E` / `#677569` | Teks kontras tinggi |
| `--leaf` / `--gold` / `--rust` | `#4B9E5C` / `#DFAA4E` / `#EA7A61` | Aksen lebih cerah agar terbaca di latar gelap |
| `--border` / `--border-strong` | `#283129` / `#39463B` | Garis tepi gelap |
| `--topbar-bg` / `--dock-bg` | `rgba(14,18,15,0.82)` / `rgba(22,28,23,0.88)` | Frosted glass gelap |

---

## 3. Typography System

- **Font Families (Google Fonts):**
  - **Sans (`--font-sans`):** `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif` (weights: `400, 500, 600, 700, 800`).
  - **Mono (`--font-mono`):** `'JetBrains Mono', ui-monospace, monospace` (weights: `400, 500, 600, 700`), selalu disertai `font-variant-numeric: tabular-nums`.
- **Hierarchy & Scale:**
  - **Hero Display (`.hero-hst-val`):** `46px`, weight `800`, `line-height: 1`, `letter-spacing: -0.04em` (satuan `.hero-hst-unit` `16px`, `#6EE7B7`).
  - **Page/Auth Heading:** `20px`, weight `800`, `letter-spacing: -0.02em`.
  - **Top Bar Title (`.top-bar__title`):** `18px`, weight `700`, `text-overflow: ellipsis`.
  - **Section / Modal Heading:** `16.5px–18px`, weight `800`.
  - **Body Default (`body`):** `14.5px`, `line-height: 1.5`.
  - **Control / Button Text:** `13.5px–14px`, weight `700`.
  - **Label & Hint (`.field-label` / `.field-hint`):** `12.5px` weight `700` / `11.5px` soft.
  - **Eyebrow / Table Header (`.eyebrow`, `th`):** `11px`, weight `800`, `text-transform: uppercase`, `letter-spacing: 0.08em`.
  - **Dock & Badge Text:** `10.5px–11px`, weight `700`.

---

## 4. Spacing, Border, Radius, & Elevation System

- **Layout Container:** `.app-shell` (`max-width: 760px`, `margin: 0 auto`, `padding-bottom: calc(108px + env(safe-area-inset-bottom))`).
- **Page & Card Spacing:**
  - `.page-container`: `padding: 15px 16px`, `gap: 13px`.
  - `.card`: `padding: 16px`.
  - `.hero-bento`: `padding: 20px 18px`, `gap: 16px`.
  - Grid helpers: `.grid-2` (`gap: 10px`), `.grid-3` (`gap: 8px`), `.heatmap-grid` (`3 kolom`, `gap: 9px`).
- **Border Radius:**
  - `--radius-sm: 12px` (input, stepper, hero-select)
  - `--radius-md: 16px` (`.cat-row`)
  - `--radius-lg: 20px` (`.card`)
  - `--radius-xl: 24px` (`.hero-bento`)
  - Modal sheet top corners: `26px`
  - `--radius-pill: 999px` (chip, badge, segmented, floating dock, toast)
- **Shadows & Elevation:**
  - `--shadow-sm`: `0 2px 8px rgba(24,32,26,0.04)` (active segmented tab, `.cat-row`)
  - `--shadow-card`: `0 4px 20px -2px rgba(24,32,26,0.05), 0 1px 2px rgba(24,32,26,0.03)`
  - `--shadow-hero`: `0 16px 38px -10px rgba(25,46,27,0.42)`
  - `--shadow-dock`: `0 14px 36px -6px rgba(24,32,26,0.18), 0 0 0 1px rgba(24,32,26,0.06)`

---

## 5. Component Inventory

1. **Buttons (`.btn`, `.pill-btn`, `.icon-btn`):**
   - Varian: `.btn--primary`, `.btn--white` (di atas hero), `.btn--glass` (transparan di hero), `.btn--secondary`, `.btn--soft`, `.btn--rust`.
   - Ukuran: default (`height: 44px`, radius `13px`), `.btn--sm` (`height: 36px`), `.btn--full` (`height: 46px`), `.pill-btn` (`height: 34px`), `.icon-btn` (`34×34px`).
2. **Cards:**
   - `.card` (standar), `.card--tap` (interaktif hover/active), `.hero-bento` (kartu utama beranda dengan progress ring SVG), `.factor-box` (kontainer taraf faktor/sub-ukur), `.cat-row` (baris kategori pengaturan dengan ikon `42×42px` + chevron kanan).
3. **Tables (`.table-scroll` + `.data-table`):**
   - Scroll horizontal, border luar `14px`, kolom pertama **sticky left** (`position: sticky; left: 0`) dengan bayangan pemisah `1px`, kelas `.num` (rata kanan), dan `.col-hi` (highlight kolom Jumlah & Rata-rata berwarna hijau lembut).
4. **Forms, Inputs, Dropdowns, & Checkboxes:**
   - `.input`, `.select` (custom SVG chevron `--chevron`), `.textarea`, `.hero-select` (transparan di atas hero). Tinggi seragam `43px`, focus ring `3px solid var(--leaf-soft)`.
   - `.stepper-row`: tombol `-` / `+` (`48×48px` atau `42×42px`) mengapit input angka tengah.
   - `.check-row`: checkbox `18×18px` dengan `accent-color: var(--leaf)`.
5. **Tabs & Chips:**
   - `.segmented` (`.segmented--2`, `.segmented--3`) untuk Auth, Rekap, RAKL 1F/2F, Cakupan, dan Jadwal.
   - `.chip` & `.chip--mono` untuk pilihan ulangan, taraf faktor, sampel, template cepat, dan filter bank template.
6. **Modals (`.modal-backdrop` + `.modal-sheet`):**
   - Bottom-sheet fullscreen mobile (`max-width: 680px`, `max-height: 92dvh`, animasi `sheetUp`) dengan `.modal-head` sticky dan `.modal-body` scrollable. Terdapat 3 modal di referensi: Buat Penelitian Baru, Bank Template Parameter, dan Buat Parameter Baru.
7. **Navigation (Top Bar & Floating Dock):**
   - `.top-bar`: sticky top frosted-glass, kiri berisi `.brand-cluster` (logo SVG custom + eyebrow `AgroNote` + judul halaman dinamis), kanan berisi tombol cepat `Auth`, `.sync-pill` (indikator dot berdenyut), dan tombol toggle tema.
   - `.dock-wrapper` + `.floating-dock`: kapsul mengambang di bawah (`max-width: 520px`, frosted-glass, `border-radius: 999px`) dengan 5 tab (`Beranda`, `Input`, orb tengah `Rekap` menonjol dengan `.dock-orb`, `Riwayat`, `Akun`).
8. **Charts / Data Visualization:**
   - **SVG Circular Progress Ring** di Hero Bento (`r="36"`, `stroke-dasharray: 226.19`, animasi `stroke-dashoffset`).
   - **Linear Progress Bar** (`.progress-track` / `.progress-fill`) pada kartu parameter di tab Input.
   - **Heatmap Denah Petak (`.heatmap-grid`):** Grid 3 kolom ulangan (`U1`, `U2`, `U3`) dengan `.plot-pill` berwarna status (`default`, `--partial`, `--done`).
9. **Notifications (`.toast-wrap` + `.toast`):**
   - Pill gelap/kontras di atas tengah (`top: 72px`) dengan ikon centang `#34D399` dan animasi `popSpring`.
10. **Komponen yang Tidak/Belum Ada di File Referensi (Perlu Dipertahankan dari Aplikasi Eksisting):**
    - *Empty states* (ketika belum ada proyek/parameter/riwayat), *Loading states* (splash screen & spinner), `ConfirmModal` (hapus proyek/parameter/entri), `PlantStatusModal` (form & riwayat mati/sulam), `TeamCollabModal`, `UpdatePromptModal`, modal persetujuan Sign-Up/Google (`consentModal`), serta input foto kamera & tipe input parameter selain `number` (`multi_metric`, `category_counts`, `checklist_detail`, `date_hst`, `text`).

---

## 6. Layout & Interaction Patterns

- **Navigasi 2-Level di Tab Akun/Pengaturan:** Tab `Akun` memakai pola *Categorized Menu* (`.cat-row`: Akun & Profil, Kolaborasi Tim, Backup & Pemulihan, Aplikasi & Pembaruan, Kelola Daftar Proyek) yang membuka sub-panel detail dengan tombol `Kembali ke Kategori`, menggantikan daftar kartu panjang sekaligus.
- **Animasi & Micro-Interactions:**
  - *Spring physics* (`--spring: cubic-bezier(0.22, 1, 0.36, 1)`).
  - `screenIn` & *staggered card entrance* (`fadeUpSpring` dengan delay `0.02s`–`0.26s` per anak ke-1 s/d ke-7).
  - `iconBounce` saat tab dock aktif, `pulseRing` pada indikator sinkron, `heroShimmer` pada Hero Bento, dan tactile scale-down (`scale(0.92–0.985)`) saat ditekan.

---

## 7. Responsive Behavior

- Shell utama dibatasi `max-width: 760px` terpusat (`margin: 0 auto`) dengan `scrollbar-gutter: stable` agar stabil di laptop/desktop.
- Media query eksplisit pada referensi: `@media (max-width: 440px)` menyembunyikan `.sync-text` pada `.sync-pill` agar *top bar* tidak sesak di layar HP kecil.
- `.heatmap-grid` di referensi dipatok `repeat(3, 1fr)` — **catatan:** untuk proyek dengan jumlah ulangan > 3 atau < 3, perlu penyesuaian responsif agar tetap rapi.

---

## 8. Daftar Aset & Dependency

- **Font Eksternal:** Google Fonts (`Plus Jakarta Sans` & `JetBrains Mono`). *(Aplikasi eksisting saat ini memakai `Archivo` & `IBM Plex Mono` di `app/index.html`.)*
- **Ikon:** Inline SVG bergaya Lucide (`stroke-width: 1.85`, `round` cap/join) — 100% kompatibel dengan dependency `lucide-react` yang sudah terpasang di `app/package.json`.
- **Logo / Brand Mark:** Inline SVG custom (kotak petak dengan tunas daun `#34D399` & `#E6B65C`) serta logo Google 4-warna pada tombol `Masuk dengan Google`.
- **Dependency Tambahan:** Tidak ada library eksternal baru yang dibutuhkan untuk mengadopsi desain ini (murni CSS tokens + SVG/Lucide).

---

## 9. Poin yang Ditandai untuk Dikonfirmasi Sebelum Implementasi

1. **Tautan "Belum punya akun? Daftar akun" di Halaman Login:** Di HTML referensi, perpindahan Login ↔ Daftar Akun hanya memakai segmented tab di atas, sedangkan di aplikasi eksisting terdapat tautan teks *"Belum punya akun? Daftar akun"* di bawah tombol Login. Apakah kedua cara tersebut dipertahankan bersamaan?
2. **Dropdown & Detail Tabel pada Halaman Rekap:** Di aplikasi eksisting, tab `Per Ulangan & Rekap` menampilkan tabel **Semua Ulangan** *ditambah* tabel **Detail U1..Un** (masing-masing dengan tombol `Salin`) dan filter slot jadwal HST. Di HTML referensi baru ditampilkan tabel `Semua Ulangan`. Apakah tabel `Detail U1..Un` dan filter jadwal HST tetap ditampilkan dengan gaya bento baru?
3. **Nama File Ekspor di Rekap (`Export to Excel` vs `Export Excel (.csv)`):** Di HTML referensi tertulis `Export Excel (.csv)` (mock), sedangkan aplikasi eksisting sudah memiliki ekspor `.xlsx` asli berumus `SUM`/`AVERAGE` (`Export to Excel`). Sebaiknya tetap mempertahankan tombol **`Export to Excel`** (`.xlsx`).
4. **Halaman/Modal yang Tidak Ada di Mock HTML:** `PlantStatusModal` (termasuk riwayat mati & tombol cepat `Sulam`), `TeamCollabModal`, `ConfirmModal`, `UpdatePromptModal`, `consentModal` (persetujuan akun), dan 5 tipe input non-angka di `FieldObservationView` & `ParameterBuilderModal` tetap akan dipertahankan dan disesuaikan tampilannya mengikuti sistem desain bento baru.
5. **Grid Denah Petak (`.heatmap-grid`) untuk >3 Ulangan:** Di referensi `grid-template-columns: repeat(3, 1fr)`. Jika penelitian memiliki misalnya 4 atau 5 ulangan, apakah ingin menggunakan `repeat(auto-fit, minmax(110px, 1fr))` / `repeat(3, 1fr)` yang membungkus ke baris bawahnya?
6. **Nama Label & Versi di UI:** Di referensi tertera `v1.1.0` dan beberapa teks contoh statis (`Test`, `Naufal Fadhil Hafizh`). Pada implementasi nyata tentu tetap memakai data dinamis dari IndexedDB dan `APP_VERSION` aplikasi.
