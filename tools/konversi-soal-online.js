#!/usr/bin/env node
/**
 * Konversi bank soal dari repo publik ainunnajib/lolos-cpns menjadi JSON
 * yang kompatibel dengan format bank soal di index.html.
 *
 * Cara jalankan: node tools/konversi-soal-online.js
 * Output: bank-soal-online.json
 */

const { execFileSync } = require('node:child_process');

const BASE =
  'https://raw.githubusercontent.com/ainunnajib/lolos-cpns/main/app/src/main/java/com/cpns/lolos/data/local/database/';

const SOURCES = [
  'QuestionSeeder.kt',
  'AdditionalTwkQuestions.kt',
  'AdditionalTiuQuestions.kt',
  'AdditionalTkpQuestions1.kt',
  'AdditionalTkpQuestions2.kt',
  'AdditionalTkpQuestions3.kt',
  'AdditionalTkpQuestions4.kt',
  'AdditionalTkpQuestions5.kt',
  'AdditionalTkpQuestions6.kt',
];

/** Ambil setiap blok QuestionEntity(...) dengan memperhitungkan string, termasuk triple quote. */
function extractBlocks(src) {
  const blocks = [];
  const needle = 'QuestionEntity(';
  let pos = 0;
  while ((pos = src.indexOf(needle, pos)) !== -1) {
    let i = pos + needle.length;
    let depth = 1;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === '"') {
        if (src.startsWith('"""', i)) {
          i += 3;
          while (i < src.length && !src.startsWith('"""', i)) i += src[i] === '\\' ? 2 : 1;
          i += 3;
        } else {
          i += 1;
          while (i < src.length && src[i] !== '"') i += src[i] === '\\' ? 2 : 1;
          i += 1;
        }
        continue;
      }
      if (c === '(') depth += 1;
      else if (c === ')') depth -= 1;
      i += 1;
    }
    blocks.push(src.slice(pos, i));
    pos = i;
  }
  return blocks;
}

function unescapeKotlin(s) {
  return s
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function field(block, name) {
  let m = block.match(new RegExp(`\\b${name}\\s*=\\s*"""([\\s\\S]*?)"""\\s*\\.trimIndent\\(\\)`));
  if (m) return m[1];
  m = block.match(new RegExp(`\\b${name}\\s*=\\s*"""([\\s\\S]*?)"""`));
  if (m) return m[1];
  m = block.match(new RegExp(`\\b${name}\\s*=\\s*"((?:\\\\.|[^"\\\\])*)"`));
  if (m) return unescapeKotlin(m[1]);
  return null;
}

function kotlinStringList(inner) {
  return [...inner.matchAll(/"((?:\\.|[^"\\])*)"/g)].map((m) => unescapeKotlin(m[1]));
}

function parseOptions(block) {
  const raw = field(block, 'options');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // bukan JSON, coba bentuk listOf di bawah
    }
  }
  const m = block.match(/\boptions\s*=\s*listOf\(([\s\S]*?)\)\s*\.toJson\(\)/);
  return m ? kotlinStringList(m[1]) : [];
}

function parseScores(block) {
  const raw = field(block, 'tkpScores');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(Number);
    } catch {
      // lanjut ke listOf
    }
  }
  const m = block.match(/\btkpScores\s*=\s*listOf\(([^)]*)\)\s*\.toJsonInt\(\)/);
  return m ? [...m[1].matchAll(/-?\d+/g)].map((x) => Number(x[0])) : [];
}

function label(sub) {
  if (!sub) return 'Umum';
  const enumPart = sub.includes('.') ? sub.split('.').pop() : sub;
  return enumPart
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function clean(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1600);
}

function stripOptionPrefix(opt) {
  return String(opt).replace(/^[A-Ea-e][.)]\s*/, '').trim();
}

/** Pasangan istilah yang tampak mirip tetapi mengubah makna secara material. */
const TERM_SWAPS = [
  ['pancasila', 'piagam jakarta'],
  ['piagam jakarta', 'pancasila'],
  ['uud 1945', 'pembukaan uud 1945'],
  ['pembukaan uud 1945', 'batang tubuh uud 1945'],
  ['budi utomo', 'sumpah pemuda'],
  ['sumpah pemuda', 'kebangkitan nasional'],
  ['kebangkitan nasional', 'budi utomo'],
  ['mahkamah konstitusi', 'mahkamah agung'],
  ['mahkamah agung', 'mahkamah konstitusi'],
  ['dpr', 'dprd'],
  ['diperkenankan', 'dilarang'],
  ['dilarang', 'diperkenankan'],
  ['wajib', 'dapat'],
  ['seluruh', 'sebagian'],
  ['semua', 'sebagian'],
  ['sebagian', 'seluruh'],
  ['sebelum', 'sesudah'],
  ['sesudah', 'sebelum'],
  ['meningkat', 'menurun'],
  ['menurun', 'meningkat'],
  ['lebih tinggi', 'lebih rendah'],
  ['lebih rendah', 'lebih tinggi'],
  ['menguatkan', 'melemahkan'],
  ['melemahkan', 'menguatkan'],
  ['kanan', 'kiri'],
  ['kiri', 'kanan'],
  ['atas', 'bawah'],
  ['bawah', 'atas'],
  ['negara', 'pemerintah daerah'],
  ['rakyat', 'warga negara'],
  ['atasan', 'rekan kerja'],
  ['rekan kerja', 'atasan'],
  ['melayani', 'menolak'],
  ['membantu', 'mengabaikan'],
  ['melaporkan', 'menyembunyikan'],
  ['menjelaskan', 'menyembunyikan'],
  ['mengabaikan', 'mendahulukan'],
  ['mendahulukan', 'mengabaikan'],
];

/** Gangguan angka: selisih kecil pada tanggal/nilai, sehingga tampak mirip. */
function numericVariants(text) {
  const out = [];
  const numbers = [...text.matchAll(/\b\d+(?:[.,]\d+)?\b/g)];
  if (!numbers.length) return out;
  for (const delta of [-2, -1, 1, 2]) {
    out.push(
      text.replace(/\b\d+(?:[.,]\d+)?\b/, (m) => {
        const n = Number(m.replace(',', '.'));
        return String(n + delta);
      })
    );
  }
  return out;
}

function lowerFirst(s) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function similarity(a, b) {
  const ta = a.toLowerCase().split(/\W+/).filter(Boolean);
  const tb = b.toLowerCase().split(/\W+/).filter(Boolean);
  const setB = new Set(tb);
  const shared = ta.filter((w) => setB.has(w)).length;
  return shared / Math.max(1, new Set([...ta, ...tb]).size);
}

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Ganti pengganggu dengan variasi yang hampir sama tampilannya dengan kunci,
 * namun berbeda secara signifikan (angka, istilah, negasi, atau syarat tambahan).
 */
function sharpenOptions(correct, wrong) {
  if (correct.length < 45) return wrong; // opsi pendek sudah cukup mirip

  const candidates = [...numericVariants(correct)];
  for (const [from, to] of TERM_SWAPS) {
    const re = new RegExp(`\\b${from}\\b`, 'i');
    if (re.test(correct)) candidates.push(correct.replace(re, to));
  }
  candidates.push(`Tidak ${lowerFirst(correct)}`);
  candidates.push(`${correct}, kecuali ditentukan lain oleh pimpinan.`);
  candidates.push(`${correct} hanya setelah persetujuan atasan.`);
  candidates.push(...wrong);

  const unique = [...new Set(candidates.map((s) => s.trim()))].filter(
    (s) => s && s !== correct.trim()
  );
  const ranked = unique
    .map((text) => ({ text, score: similarity(text, correct) }))
    .sort((a, b) => b.score - a.score);

  // Maksimal dua variasi buatan; sisanya opsi asli agar tidak ada tiga opsi
  // yang nyaris identik hanya karena tambahan kata.
  const generated = ranked.slice(0, 2).map((x) => x.text);
  const originals = shuffle(wrong.filter((w) => w && w !== correct.trim()));
  const rest = ranked.slice(2).map((x) => x.text);

  const used = new Set();
  const picks = [];
  for (const text of [...generated, ...originals, ...rest, ...wrong]) {
    const key = String(text).toLowerCase().trim();
    if (!key || key === correct.toLowerCase().trim() || used.has(key)) continue;
    used.add(key);
    picks.push(text);
    if (picks.length === 4) break;
  }
  while (picks.length < 4) {
    picks.push(`${correct} (variasi ${picks.length + 1})`);
  }
  return shuffle(picks);
}

async function main() {
  const seen = new Set();
  const bank = { twk: [], tiu: [], tkp: [] };
  const stats = { twk: 0, tiu: 0, tkp: 0, skipped: 0 };

  for (const file of SOURCES) {
    const src = execFileSync('curl', ['-fsSL', BASE + file], {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });

    for (const block of extractBlocks(src)) {
      const id = field(block, 'id');
      const category = field(block, 'category');
      const options = parseOptions(block).map(stripOptionPrefix);
      const correctAnswer = Number((block.match(/\bcorrectAnswer\s*=\s*(\d+)/) || [])[1]);
      const explanation = clean(field(block, 'explanation'));
      const subcat = label(field(block, 'subCategory'));
      const stem = clean(field(block, 'questionText'));
      const difficulty = field(block, 'difficulty');

      if (!id || seen.has(id) || options.length !== 5 || !stem) {
        stats.skipped += 1;
        continue;
      }
      if (!Number.isInteger(correctAnswer) || correctAnswer < 0 || correctAnswer > 4) {
        stats.skipped += 1;
        continue;
      }
      // Hanya soal menengah/sulit yang dipakai, sesuai permintaan tingkat kesulitan HOTS.
      if (difficulty === 'easy') {
        stats.skipped += 1;
        continue;
      }

      const correct = options[correctAnswer];
      const wrong = options.filter((_, i) => i !== correctAnswer);
      seen.add(id);

      if (category === 'TWK' || category === 'TIU') {
        const sharpened = shuffle([correct, ...sharpenOptions(correct, wrong)]);
        const entry = [id, subcat, stem, sharpened, sharpened.indexOf(correct), explanation];
        if (category === 'TWK') {
          bank.twk.push(entry);
          stats.twk += 1;
        } else {
          bank.tiu.push(entry);
          stats.tiu += 1;
        }
      } else if (category === 'TKP') {
        const scores = parseScores(block);
        if (scores.length !== 5) {
          seen.delete(id);
          stats.skipped += 1;
          continue;
        }
        const wrongScores = scores.filter((_, i) => i !== correctAnswer);
        const pairs = [
          { text: correct, score: 5 },
          ...sharpenOptions(correct, wrong).map((text, i) => ({
            text,
            score: wrongScores[i % Math.max(1, wrongScores.length)],
          })),
        ];
        const mixed = shuffle(pairs);
        bank.tkp.push([id, subcat, stem, mixed.map(p => [p.text, p.score]), explanation]);
        stats.tkp += 1;
      } else {
        seen.delete(id);
        stats.skipped += 1;
      }
    }
  }

  await import('node:fs/promises').then((fs) =>
    fs.writeFile('bank-soal-online.json', JSON.stringify(bank, null, 2) + '\n', 'utf8')
  );
  console.log('Selesai:', stats);
  console.log(
    `Contoh TWK: ${JSON.stringify(bank.twk[0]).slice(0, 220)}...\n` +
      `Contoh TKP: ${JSON.stringify(bank.tkp[0]).slice(0, 220)}...`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
