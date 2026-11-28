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

      if (!id || seen.has(id) || options.length !== 5 || !stem) {
        stats.skipped += 1;
        continue;
      }
      if (!Number.isInteger(correctAnswer) || correctAnswer < 0 || correctAnswer > 4) {
        stats.skipped += 1;
        continue;
      }

      seen.add(id);
      if (category === 'TWK') {
        bank.twk.push([id, subcat, stem, options, correctAnswer, explanation]);
        stats.twk += 1;
      } else if (category === 'TIU') {
        bank.tiu.push([id, subcat, stem, options, correctAnswer, explanation]);
        stats.tiu += 1;
      } else if (category === 'TKP') {
        const scores = parseScores(block);
        if (scores.length !== 5) {
          seen.delete(id);
          stats.skipped += 1;
          continue;
        }
        bank.tkp.push([id, subcat, stem, options.map((text, i) => [text, scores[i]]), explanation]);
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
