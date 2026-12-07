# Roadmap Pengembangan & Strategi Produk AgroNote

## 1. Kelebihan APK Android Dibanding Web-App (Saat Ini)
1. **Keamanan Data Lokal**: Data penelitian & foto tersimpan di ruang internal aplikasi Android, tidak ikut terhapus jika pengguna membersihkan cache/data browser Chrome.
2. **Berbagi File Lebih Praktis**: Ekspor Excel (`.xlsx`) dan backup `.json` langsung memicu menu *Share* bawaan Android (kirim ke WhatsApp, Drive, WPS/Excel) tanpa mencari di folder *Downloads* browser.
3. **In-App Update**: Unduh pembaruan dengan *progress bar* dan pasang langsung dari dalam aplikasi menggunakan keystore rilis yang konsisten.

## 2. Ide Fitur Eksklusif Native Android (Masa Depan)
- **Notifikasi Pengingat Jadwal Pengamatan Offline** (`@capacitor/local-notifications`): Pengingat otomatis di HP saat tanaman memasuki jadwal HST (mis. 14/21/28 HST) atau pengingat pengamatan harian Pagi/Siang/Sore meski tanpa internet.
- **Kontrol Tombol Volume Fisik HP**: Mengubah angka *stepper* atau menyimpan & lanjut ke sampel berikutnya memakai tombol Volume Up/Down saat tangan kotor atau memegang alat ukur di lahan.
- **Auto-Tagging Lokasi GPS Petak** (`@capacitor/geolocation`): Mencatat koordinat lokasi lahan secara otomatis.
- **Widget Layar Utama**: Ringkasan umur HST aktif dan progres pengamatan hari ini langsung di home screen Android.

## 3. Rencana Monetisasi Bertahap (Ramah Mahasiswa)
1. **Tahap Adopsi (Gratis)**: Input lapangan, kolaborasi tim, rekap tabel, dan ekspor `.xlsx` gratis agar cepat dipakai luas oleh mahasiswa dan peneliti.
2. **Dukungan Sukarela**: Tautan traktir/donasi opsional (mis. Saweria/Trakteer/QRIS) di halaman informasi/akun tanpa mengganggu alur kerja.
3. **Freemium Analisis Statistik (Fitur Mendatang)**: Modul otomatis **Sidik Ragam (ANOVA RAL/RAKL)**, **Uji Lanjut (Duncan/BNT/BNJ)** dengan notasi huruf otomatis siap tempel skripsi sebagai fitur Pro berbayar terjangkau (mis. per proyek/semester), atau opsi *Rewarded Ad* tunggal saat ekspor laporan.
