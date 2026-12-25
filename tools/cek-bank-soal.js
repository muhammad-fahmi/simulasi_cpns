#!/usr/bin/env node
/**
 * Periksa bank-soal-online.json: struktur, materi sesuai KepmenPANRB 674/2026,
 * dan pola panjang opsi yang membuat kunci mudah ditebak.
 *
 * Cara jalankan: node tools/cek-bank-soal.js
 */
const fs = require('node:fs');
const path = require('node:path');

const bank = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'bank-soal-online.json'), 'utf8'));
const MATERI = {
  twk: ['Nasionalisme', 'Integritas', 'Bela Negara', 'Empat Konsensus Kebangsaan', 'Bahasa Indonesia'],
  tiu: ['Silogisme', 'Silogisme (Dua Kesimpulan)', 'Penalaran Induktif', 'Analitis'],
  tkp: ['Pelayanan Publik', 'Jejaring Kerja', 'Sosial Budaya', 'Teknologi Informasi (TIK)', 'Profesionalisme', 'Anti-Radikalisme'],
};

const masalah = [];
const ids = new Set();
const stems = new Set();
if (bank.versi !== 'kepmenpanrb-674-2026') masalah.push(`versi tidak dikenal: ${bank.versi}`);

for (const [subtes, materi] of Object.entries(MATERI)) {
  const jumlah = Object.fromEntries(materi.map((m) => [m, 0]));
  let kunciTerpanjang = 0;
  for (const q of bank[subtes]) {
    const [id, aspek, stem, opsi] = q;
    const teks = subtes === 'tkp' ? opsi.map((o) => o[0]) : opsi;
    const kunci = subtes === 'tkp' ? opsi.findIndex((o) => o[1] === 5) : q[4];
    const pembahasan = subtes === 'tkp' ? q[4] : q[5];
    if (ids.has(id)) masalah.push(`${id}: id ganda`);
    if (stems.has(stem)) masalah.push(`${id}: soal ganda`);
    ids.add(id);
    stems.add(stem);
    if (!(aspek in jumlah)) masalah.push(`${id}: materi di luar kisi-kisi (${aspek})`);
    else jumlah[aspek] += 1;
    if (teks.length !== 5 || new Set(teks).size !== 5) masalah.push(`${id}: harus ada 5 opsi berbeda`);
    if (!teks[kunci]) masalah.push(`${id}: kunci tidak valid`);
    if (!pembahasan) masalah.push(`${id}: pembahasan kosong`);
    if (subtes === 'tkp' && opsi.map((o) => o[1]).sort().join() !== '1,2,3,4,5') masalah.push(`${id}: skor harus 1-5`);
    if (teks[kunci] && teks.every((t, i) => i === kunci || t.length < teks[kunci].length)) kunciTerpanjang += 1;
  }
  console.log(subtes.toUpperCase(), bank[subtes].length, 'soal', jumlah, `kunci terpanjang: ${kunciTerpanjang}`);
}

masalah.forEach((m) => console.error('MASALAH', m));
if (masalah.length) process.exit(1);
console.log('Bank soal valid.');
