# AgroNote — Catatan Penelitian & Praktikum Agronomi (PWA + Android APK)

**AgroNote** adalah aplikasi pencatatan data penelitian lapangan agroteknologi berbasis **Offline-First** (Web/PWA untuk Desktop, iOS Safari, & Android Browser, serta aplikasi native Android `.apk`). Aplikasi ini dirancang untuk membantu mahasiswa, dosen, dan peneliti pertanian mencatat pengamatan langsung di lahan tanpa ketergantungan sinyal internet dan langsung merekap hasilnya ke format siap olah di Excel.

---

## Kegunaan & Fungsi Utama

1. **Perancangan Percobaan (RAKL 1 Faktor & Faktorial 2 Faktor)**
   - Membuat proyek penelitian baru lengkap dengan faktor perlakuan, jumlah ulangan (blok), jumlah sampel per petak, dan tanggal tanam untuk perhitungan umur tanaman (**HST**) otomatis.
   - Mendukung **pengacakan denah petak otomatis** maupun **pengaturan denah manual** sesuai kondisi lahan, serta template penelitian siap pakai.
2. **Pencatatan Lapangan Cepat & Dinamis**
   - Mendukung berbagai tipe parameter pengamatan: **Angka / Rata-rata Ulangan Ukur (Sub-ukur)** dengan tombol stepper `+/-`, **Multi-Metrik**, **Hitung Kategori Berbobot**, **Checklist + Keparahan OPT**, **Tanggal Kejadian (HST)**, dan **Catatan Teks**.
   - Dilengkapi **Status Tanaman (Mati / Sulam)** agar sampel yang mati otomatis dilewati saat input, serta tombol cepat **Sulam** dari riwayat.
   - Mendukung lampiran foto dokumentasi (terkompresi otomatis) dan catatan kondisi lapangan.
3. **Bank Template Parameter Komunitas**
   - Menyediakan katalog parameter siap pakai (Tinggi Tanaman, Jumlah Daun, SPAD, pH Tanah, Bobot Panen, dll.) yang dapat langsung dipakai atau dikustomisasi, serta deduplikasi otomatis saat membagikan parameter baru.
4. **Rekap Data & Export to Excel Berumus**
   - Menyajikan tabulasi otomatis **Per Ulangan & Rekap** serta **Data Mentah**, lengkap dengan tombol **Salin (TSV)** di setiap tabel.
   - **Export to Excel (`.xlsx`)** menyusun **1 sheet = 1 parameter** dengan tabel berdampingan rapi (jarak 2 kolom) serta rumus Excel asli (`SUM(...)` dan `AVERAGE(...)`) pada kolom Jumlah dan Rata-rata.
5. **Offline-First, Kolaborasi Tim, & Keamanan Data**
   - Data penelitian disimpan secara lokal di perangkat (`IndexedDB` + *persistent storage*) agar tetap aman di lahan tanpa sinyal.
   - Mendukung **Kolaborasi Tim** lewat kode ruang (`AGRO-XXXX`) yang otomatis antre saat offline dan sinkron saat online.
   - Mendukung **Ekspor/Impor Backup `.json`** serta **Backup & Pulihkan Google Drive pribadi** (`AgroNote_AutoBackup.json`) dengan proteksi anti-timpa data kosong.

---
