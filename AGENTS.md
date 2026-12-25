# Project instructions

- Setiap kali melakukan perubahan pada file proyek ini, **commit perubahan tersebut dengan pesan yang deskriptif, lalu push ke branch `master`** (`origin/master`).
- Gunakan branch `master` sebagai branch utama; jangan membuat branch baru kecuali diminta.
- Sebelum commit, periksa `git status` dan `git diff` agar hanya perubahan yang dimaksud yang ikut tercommit.
- Jangan commit file yang berisi rahasia/kredensial atau file build yang tidak diperlukan.
- Bank soal online (`bank-soal-online.json`) ditulis langsung sesuai kisi-kisi KepmenPANRB 674/2026. Nilai `versi` harus sama dengan `ONLINE_BANK_VERSI` di `index.html`; bank dengan versi lain ditolak aplikasi.
- Setelah mengubah bank soal, jalankan `node tools/cek-bank-soal.js`.
- `tools/konversi-soal-online.js` adalah arsip pengonversi soal model lama dari repo `ainunnajib/lolos-cpns`. Hasilnya (`bank-soal-lama.json`) tidak dipakai aplikasi.
