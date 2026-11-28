# Project instructions

- Setiap kali melakukan perubahan pada file proyek ini, **commit perubahan tersebut dengan pesan yang deskriptif, lalu push ke branch `master`** (`origin/master`).
- Gunakan branch `master` sebagai branch utama; jangan membuat branch baru kecuali diminta.
- Sebelum commit, periksa `git status` dan `git diff` agar hanya perubahan yang dimaksud yang ikut tercommit.
- Jangan commit file yang berisi rahasia/kredensial atau file build yang tidak diperlukan.
- Bank soal online (`bank-soal-online.json`) berasal dari repo publik `ainunnajib/lolos-cpns`. Regenerate dengan: `node --allow-child-process --allow-fs-write=. tools/konversi-soal-online.js`.
- Kualitas opsi jawaban diatur di `tools/konversi-soal-online.js`: `sharpenOptions` untuk near-miss otomatis dan `CURATED_OPTIONS` untuk kurasi manual.
