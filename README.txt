BATTLE ARCHIVE WIKI — konsep awal
=================================

CARA MEMBUKA
  1. Ekstrak seluruh isi ZIP (jangan dibuka dari dalam ZIP).
  2. Klik dua kali index.html. Video berjalan langsung, tanpa server.
  3. Untuk hasil terbaik saat dipublikasikan, upload satu folder ini ke hosting
     (server harus mendukung "Range requests", hampir semua hosting sudah).

ISI FOLDER
  index.html            struktur & teks halaman
  css/style.css         seluruh tampilan, warna, animasi
  css/lanyard.css       tata letak panggung lanyard 3D
  css/settings.css      tombol gear + panel Settings
  css/glass.css         tema Liquid Glass (aktif hanya saat <html class="lg">)
  js/main.js            skeleton loader, video, glow kursor, efek scroll, tombol
  js/lanyard.js         lanyard 3D (WebGL buatan sendiri + fisika tali), tanpa library
  js/liquid-glass.js    efek dinamis Liquid Glass (lensa kursor, orb, kilau mengikuti kursor)
  js/settings.js        saklar 3D Lanyard & Liquid Glass (disimpan di browser)
  js/glass-fx.js        smooth scroll, motion blur, dan zoom-in blur (hanya aktif saat Liquid Glass ON)
  assets/video/hero.mp4 video ASLI Anda (byte-identik, tidak di-compress / encode ulang)
  assets/img/poster.jpg frame pertama video (tampil sesaat sebelum video siap)

CATATAN
  - Skeleton shimmer: 3 detik, hanya sekali per sesi browser.
    Untuk melihat lagi: tambahkan ?loader di akhir URL (index.html?loader)
    atau buka tab baru. Durasi diubah lewat LOADER_MS di js/main.js.
  - Video tidak punya suara; loop-nya fade halus di ujung agar tidak "patah".
    Ada tombol Pause video di pojok kanan bawah hero.
  - Font (Barlow Condensed, Zen Maru Gothic, IBM Plex Mono) dimuat dari Google Fonts,
    jadi butuh internet. Tanpa internet, browser memakai font cadangan.
  - Tombol "Coming soon" (Windows, Mac) dan "Coming 2027" (iOS) masih placeholder. Tombol Android sudah aktif (lihat FITUR v4).
  - Teks hak cipta di footer menyatakan proyek ini tidak berafiliasi dengan Nexon/Yostar.

FITUR v2
  - Lanyard 3D tepat di bawah "What is Battle Archive?": jatuh lalu menggantung.
    Tarik kartu dengan mouse/jari, klik untuk membalik, scroll membuatnya berayun.
    Keyboard: Enter/Spasi = balik, tombol panah = dorong.
  - Kartu adalah desain ORIGINAL "Battle Archive Access Pass" (bukan kartu/logo Abydos).
    Ganti tampilan kartu di js/lanyard.js, fungsi drawFront() dan drawBack().
  - Settings (ikon gear di navbar): saklar 3D Lanyard dan Liquid Glass, tombol Reset.
    Default: Lanyard ON, Liquid Glass OFF. Pilihan tersimpan di browser.
  - Liquid Glass: seluruh situs jadi kaca ala macOS (video jadi wallpaper penuh,
    panel kaca buram, tepi berkilau mengikuti kursor, tombol kenyal, lensa kursor).
    Butuh browser modern (Chrome/Edge/Safari/Firefox terbaru).
  - Uji cepat lewat URL:  index.html?glass=1   index.html?lanyard=0
  - Lanyard butuh WebGL; jika tidak ada, saklarnya otomatis nonaktif dan situs tetap normal.
  - Gerakan dikurangi (prefers-reduced-motion): efek lensa dimatikan.

FITUR v3
  - Nama developer diganti menjadi Fendi di seluruh situs (teks, kartu lanyard, deskripsi).
  - Saat Liquid Glass ON:
      * Smooth scroll: scroll mouse/trackpad meluncur halus (inertia).
      * Motion blur: layar mengabur searah gerak sesuai kecepatan scroll, hilang saat berhenti.
      * Zoom-in blur: tiap blok konten membesar dari blur menjadi tajam saat pertama kali
        muncul dari bawah. Hanya SEKALI per elemen (scroll naik-turun tidak mengulang).
  - Liquid Glass dipercantik ala macOS Tahoe: refraksi tepi (kaca membelokkan latar di
    pinggir panel; Chrome/Edge), rim spekular terang dari kiri-atas, kilau menyapu saat hover,
    scroll-edge blur di bawah navbar, saklar kaca, lensa kursor yang membesarkan isi di bawahnya.
    Di Safari/Firefox refraksi tepi diganti blur biasa; tampilan tetap rapi.
  - Semua efek gerak mati otomatis jika sistem memakai "Reduce motion".
  - Di layar sentuh: smooth scroll & motion blur tidak dipakai (scroll native sudah halus),
    zoom-in blur tetap jalan.

FILE BARU v4
  css/download.css      tombol Android, label Beta, dan jendela peringatan sebelum download
  css/music.css         tampilan bagian Music di panel Settings
  js/download.js        logika download APK + pembatasan ponsel/tablet
  js/music.js           pemutar musik latar (daftar lagu ada di bagian atas file ini)
  assets/audio/         5 lagu (mp3)
  downloads/android/    FOLDER APK (isinya hanya file .apk)

FITUR v4 — DOWNLOAD ANDROID (BETA)
  - PENTING: file APK TIDAK ikut di dalam ZIP ini (terlalu besar). Salin Battle_Archive.apk
    Anda ke folder downloads/android/ sebelum mengunggah situs. Folder itu sudah disiapkan (kosong).
  - Tombol "Download APK" di bagian Release > Android. Saat ditekan muncul peringatan beta
    (bahasa Inggris): game masih dalam pengembangan, update hanya lewat situs ini, dan tidak
    ada pemberitahuan update. Setelah itu pengunjung menekan "Download APK".
  - Hanya ponsel dan tablet. Di komputer desktop tombolnya terkunci ("Phone & tablet only")
    dan hanya memunculkan pesan. Windows & Mac memakai tombol "Coming soon" (bahasa Inggris).
  - Ukuran file tampil otomatis di jendela download (butuh server http/https).
  - Uji di komputer:  index.html?device=mobile   atau   index.html?device=desktop

  CARA UPDATE APK (tanpa mengubah kode, tanpa mengunggah ulang yang lain)
    1. Buka folder downloads/android/
    2. Hapus APK lama, taruh APK baru.
    3. Selesai.
  Catatan penting:
    - Paling aman beri nama file yang SAMA: Battle_Archive.apk. Ini bekerja di semua hosting.
    - Kalau nama file berbeda, situs membaca isi folder secara otomatis. Itu hanya bisa kalau
      hosting mengizinkan daftar isi folder (Apache/Nginx autoindex). Di hosting yang tidak
      mengizinkan (mis. GitHub Pages, Netlify), tombol akan mencari Battle_Archive.apk.
    - Jangan biarkan dua APK di folder yang sama. Kalau ada dua, dipakai yang namanya paling besar.
    - Cek batas ukuran file di hosting Anda: APK ini sekitar 478 MB.

FITUR v4 — MUSIK LATAR
  - 5 lagu diputar berurutan: 1 > 2 > 3 > 4 > 5, lalu mengulang dari 1.
  - Kontrol ada di Settings (ikon gear) > Music:
      * Volume 0%-100%, dengan tombol mute / unmute (ikon speaker) di sebelah kanan volume.
      * "Play only one song": ON > pilih lagu > tekan OK > hanya lagu itu yang diulang.
        Tombol Queue muncul untuk mengganti lagu; pilih lagu lain lalu OK. OFF > kembali berurutan.
  - Browser memblokir suara sebelum pengunjung menyentuh halaman, jadi musik mulai pada
    ketukan / klik / tombol pertama. Pilihan volume, mute, dan lagu tersimpan di browser.
  - Ganti lagu: taruh mp3 di assets/audio/ lalu ubah daftar TRACKS di bagian atas js/music.js.
  - Urutan saat ini: 1 Constant Moderato, 2 Shooting Stars, 3 Sunset Memory, 4 OST 339,
    5 Unwelcome School.
