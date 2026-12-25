#!/usr/bin/env node
/**
 * Konversi bank soal dari repo publik ainunnajib/lolos-cpns menjadi JSON
 * yang kompatibel dengan format bank soal di index.html.
 *
 * Cara jalankan: node tools/konversi-soal-online.js
 * Output: bank-soal-lama.json
 *
 * ARSIP: soal dari repo ini memakai model lama dan tidak lagi dipakai aplikasi.
 * bank-soal-online.json kini ditulis langsung sesuai KepmenPANRB 674/2026.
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

/** Kata kerja yang diganti dengan antonim agar opsi negasi tetap alami. */
const VERB_ANTONYMS = [
  ['memprioritaskan', 'menunda'],
  ['mendengarkan', 'mengabaikan'],
  ['menyembunyikan', 'mengungkapkan'],
  ['menjelaskan', 'menyembunyikan'],
  ['menghormati', 'meremehkan'],
  ['meningkatkan', 'menurunkan'],
  ['berkomunikasi', 'menghindari komunikasi'],
  ['mengakui', 'menyangkal'],
  ['mendampingi', 'membiarkan'],
  ['melindungi', 'mengabaikan'],
  ['menguatkan', 'melemahkan'],
  ['menyampaikan', 'memendam'],
  ['mengikuti', 'mengabaikan'],
  ['mengarahkan', 'membiarkan'],
  ['mengabaikan', 'memperhatikan'],
  ['menolak', 'menerima'],
  ['menerima', 'menolak'],
  ['meminta', 'menolak'],
  ['membantu', 'mengabaikan'],
  ['melaporkan', 'menyembunyikan'],
  ['melayani', 'menolak'],
  ['menggunakan', 'menghindari'],
  ['mendorong', 'menghambat'],
  ['menjaga', 'mengabaikan'],
];

function negateNaturally(text) {
  for (const [from, to] of VERB_ANTONYMS) {
    const re = new RegExp(`\\b${from}\\b`, 'i');
    const match = text.match(re);
    if (!match) continue;
    const replacement = match[0][0] === match[0][0].toUpperCase() ? capitalize(to) : to;
    return text.replace(re, replacement);
  }
  return null;
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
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
  const naturalNegation = negateNaturally(correct);
  if (naturalNegation) candidates.push(naturalNegation);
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

/**
 * Kurasi manual sebagian soal: opsi near-miss yang dirumuskan manusia agar
 * lebih alami daripada hasil transformasi otomatis.
 * TWK/TIU: { options: [5 teks], correctIdx }
 * TKP:     { options: [[teks, skor], ...5] }
 */
const CURATED_OPTIONS = {
  twk_014: {
    options: [
      'WNI sejak kelahiran, tidak pernah menjadi WNA, mampu secara rohani dan jasmani',
      'WNI sejak kelahiran, pernah menjadi WNA, mampu secara rohani dan jasmani',
      'WNI berdasarkan naturalisasi, tidak pernah menjadi WNA, mampu secara rohani dan jasmani',
      'WNI sejak kelahiran, tidak pernah menjadi WNA, mampu secara jasmani saja',
      'WNI sejak kelahiran, tidak pernah menjadi WNA, tidak mampu secara rohani dan jasmani',
    ],
    correctIdx: 0,
  },
  twk_028: {
    options: [
      'Melakukan pelanggaran hukum berupa pengkhianatan terhadap negara, korupsi, penyuapan, tindak pidana berat lainnya, atau perbuatan tercela',
      'Melakukan pelanggaran hukum berupa pengkhianatan terhadap pemerintah daerah, korupsi, penyuapan, tindak pidana berat lainnya, atau perbuatan tercela',
      'Melakukan pelanggaran hukum berupa pengkhianatan terhadap negara, korupsi, penyuapan, atau perbuatan tercela',
      'Melakukan pelanggaran hukum berupa pengkhianatan terhadap negara, korupsi, penyuapan, tindak pidana berat lainnya, tanpa perbuatan tercela',
      'Tidak mampu memimpin negara karena alasan kesehatan',
    ],
    correctIdx: 0,
  },
  twk_029: {
    options: [
      'Keputusan diambil dengan musyawarah untuk mencapai mufakat',
      'Keputusan diambil dengan musyawarah untuk mencapai suara terbanyak',
      'Keputusan diambil dengan musyawarah, tetapi pemimpin menetapkan hasil akhirnya',
      'Keputusan diambil dengan musyawarah yang diwakili oleh DPR saja',
      'Keputusan diambil tanpa musyawarah oleh pemimpin',
    ],
    correctIdx: 0,
  },
  twk_030: {
    options: [
      'Cara pandang bangsa Indonesia tentang diri dan lingkungannya',
      'Cara pandang bangsa Indonesia tentang lingkungannya saja',
      'Cara pandang pemerintah pusat tentang wilayah perbatasan',
      'Kebijakan pertahanan dan keamanan nasional',
      'Undang-undang tentang pengelolaan wilayah laut',
    ],
    correctIdx: 0,
  },
  twk_add_005: {
    options: [
      'Dapat menyesuaikan dengan perkembangan zaman tanpa mengubah nilai dasarnya',
      'Dapat menyesuaikan dengan perkembangan zaman termasuk nilai dasarnya',
      'Dapat diubah sesuai perkembangan zaman tanpa mempertimbangkan nilai dasar',
      'Tidak dapat diubah dalam situasi apa pun',
      'Dapat diadopsi dari luar negeri tanpa mengubah nilai dasarnya',
    ],
    correctIdx: 0,
  },
  twk_add_010: {
    options: [
      'Organik dan hierarkis',
      'Organik tetapi tidak hierarkis',
      'Hierarkis tetapi tidak organik',
      'Saling bertentangan dan terpisah',
      'Berdiri sendiri tanpa hubungan',
    ],
    correctIdx: 0,
  },
  tiu_013: {
    options: [
      'Budi adalah lulusan kedokteran',
      'Budi mungkin lulusan kedokteran',
      'Budi bukan lulusan kedokteran',
      'Semua lulusan kedokteran adalah dokter',
      'Tidak ada kesimpulan yang dapat ditarik',
    ],
    correctIdx: 0,
  },
  tiu_015: {
    options: [
      'Hujan tidak turun',
      'Hujan turun meskipun jalanan tidak basah',
      'Mungkin hujan turun',
      'Jalanan kering karena baru disapu',
      'Tidak ada hubungan antara hujan dan jalanan basah',
    ],
    correctIdx: 0,
  },
  tiu_add_101: {
    options: [
      'Beberapa pejabat harus dihukum',
      'Semua pejabat harus dihukum',
      'Semua yang dihukum adalah pejabat',
      'Tidak ada pejabat yang harus dihukum',
      'Tidak dapat disimpulkan',
    ],
    correctIdx: 0,
  },
  tkp_001: {
    options: [
      ['Meminta maaf kepada antrian, menjelaskan situasinya, lalu membantu warga tersebut sebaik mungkin', 5],
      ['Menjelaskan situasinya kepada antrian dan tetap membantu warga, tanpa meminta maaf', 4],
      ['Membantu warga tersebut terlebih dahulu tanpa menjelaskan kepada antrian', 3],
      ['Menyuruh warga tersebut menunggu sampai antrean selesai', 2],
      ['Mengabaikan warga tersebut dan melayani antrean berikutnya', 1],
    ],
  },
  tkp_002: {
    options: [
      ['Mendengarkan keluhannya dengan sabar, meminta maaf, dan menjelaskan prosesnya', 5],
      ['Menjelaskan prosesnya dengan sabar, tanpa meminta maaf atas keterlambatan', 4],
      ['Meminta warga bersabar sambil mengecek status berkasnya', 3],
      ['Menyalahkan bagian lain yang memperlambat proses', 2],
      ['Mengabaikan keluhannya dan tetap bekerja', 1],
    ],
  },
  tkp_003: {
    options: [
      ['Meminta izin atasan terlebih dahulu untuk melayaninya', 5],
      ['Melayaninya setelah memberi tahu rekan kerja, tanpa meminta izin atasan', 4],
      ['Meminta rekan yang masih senggang untuk melayani warga tersebut', 3],
      ['Menyuruh warga datang besok pagi tanpa penjelasan lebih lanjut', 2],
      ['Menolak melayani karena jam pelayanan telah berakhir', 1],
    ],
  },
  tkp_006: {
    options: [
      ['Berkomunikasi dengannya untuk mengetahui kendalanya dan mencari solusi bersama', 5],
      ['Menanyakan kendalanya, lalu mengerjakan bagiannya sendiri tanpa solusi bersama', 4],
      ['Mengingatkan secara tertulis agar segera berkontribusi', 3],
      ['Membiarkan saja dan fokus menyelesaikan bagian sendiri', 2],
      ['Menegurnya di depan anggota lain agar malu', 1],
    ],
  },
  tkp_117: {
    options: [
      ['Tidak menyebarkan berita tersebut dan mengklarifikasi kebenarannya melalui kanal resmi', 5],
      ['Tidak menyebarkan berita tersebut, tetapi menyimpannya sebagai informasi pribadi', 4],
      ['Menanyakan kebenaran berita tersebut kepada pihak berwenang sebelum menanggapi', 3],
      ['Mengabaikan berita tersebut tanpa melakukan klarifikasi', 2],
      ['Meneruskan berita tersebut untuk memperingatkan teman dekat', 1],
    ],
  },
  tkp_150: {
    options: [
      ['Tetap bekerja dengan penyesuaian kemampuan dan mengomunikasikan kondisinya kepada tim', 5],
      ['Tetap bekerja penuh seperti biasa tanpa memberi tahu tim', 4],
      ['Meminta bantuan rekan untuk sebagian tugas dan tetap menyelesaikan bagian penting', 3],
      ['Meminta perpanjangan deadline tanpa mengajukan alternatif', 2],
      ['Tidak masuk dan membiarkan deadline terlewat', 1],
    ],
  },
  tkp_186: {
    options: [
      ['Tidak memanfaatkan informasi tersebut dan menjaga kerahasiaannya', 5],
      ['Melaporkan informasi tersebut kepada atasan untuk ditindaklanjuti sesuai prosedur', 4],
      ['Tidak memanfaatkannya, tetapi menceritakannya kepada rekan dekat', 3],
      ['Menyimpan informasi tersebut untuk dipertimbangkan kemudian', 2],
      ['Memanfaatkan informasi tersebut untuk keuntungan pribadi', 1],
    ],
  },
  tkp_190: {
    options: [
      ['Tidak ikut melakukan dan menyarankan perbaikan sistem absensi', 5],
      ['Tidak ikut melakukan, tetapi tidak melaporkan praktik tersebut', 4],
      ['Menegur rekan yang titip absen secara langsung', 3],
      ['Melaporkan praktik tersebut ke atasan tanpa mengusulkan perbaikan', 2],
      ['Ikut melakukan karena sudah menjadi kebiasaan', 1],
    ],
  },
  tkp_193: {
    options: [
      ['Tidak menggunakan aset kantor karena bertentangan dengan aturan', 5],
      ['Menggunakan aset kantor dengan izin tertulis atasan', 4],
      ['Menggunakan aset kantor di luar jam kerja dengan penggantian biaya', 3],
      ['Menggunakan aset kantor karena tidak ada yang mengetahui', 2],
      ['Menggunakan aset kantor dan tidak melaporkannya', 1],
    ],
  },
  tkp_211: {
    options: [
      ['Mempelajari kelebihan pendahulu dan membangun kepercayaan tim', 5],
      ['Mempertahankan pendekatan pendahulu sambil memperkenalkan perbaikan bertahap', 4],
      ['Meniru persis gaya kepemimpinan pendahulu', 3],
      ['Langsung mengubah seluruh kebijakan sebelumnya', 2],
      ['Menjelek-jelekkan pendahulu untuk membangun citra sendiri', 1],
    ],
  },
};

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
      let subcat = label(field(block, 'subCategory'));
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
      // KepmenPANRB No. 674 Tahun 2026: Sinonim, Antonim, dan Analogi Verbal tidak lagi diujikan pada TIU.
      if (category === 'TIU' && /sinonim|antonim|analogi/i.test(subcat)) {
        stats.skipped += 1;
        continue;
      }
      if (category === 'TWK') {
        if (/pancasila|uud|nkri|bhin+eka|pilar negara|tata negara/i.test(subcat)) {
          subcat = 'Empat Konsensus Kebangsaan';
        } else if (/bela\s*negara/i.test(subcat)) {
          subcat = 'Bela Negara';
        } else if (/bahasa/i.test(subcat)) {
          subcat = 'Bahasa Indonesia';
        }
      }

      const correct = options[correctAnswer];
      const wrong = options.filter((_, i) => i !== correctAnswer);
      seen.add(id);

      const curated = CURATED_OPTIONS[id];
      if (curated && category === 'TKP') {
        bank.tkp.push([id, subcat, stem, curated.options, explanation]);
        stats.tkp += 1;
        continue;
      }
      if (curated && (category === 'TWK' || category === 'TIU')) {
        const entry = [id, subcat, stem, curated.options, curated.correctIdx, explanation];
        if (category === 'TWK') {
          bank.twk.push(entry);
          stats.twk += 1;
        } else {
          bank.tiu.push(entry);
          stats.tiu += 1;
        }
        continue;
      }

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
    fs.writeFile('bank-soal-lama.json', JSON.stringify(bank, null, 2) + '\n', 'utf8')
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
