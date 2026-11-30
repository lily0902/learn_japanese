/**
 * 把課程的單字（不含主題單字）匯出給 lookup.py 查重音：
 *   npx tsx scripts/accent/export-words.ts
 * 輸出 scripts/accent/.words.json，和重音題對照用的字 .pair-words.json（都不進版控）
 */
import { writeFileSync } from 'node:fs';
import { UNITS, unitLabel } from '../../src/data';
import { PITCH_PAIR_CANDIDATES } from '../../src/data/pitchPairs';
import { toHiragana } from '../../src/lib/kana';
import { kana, plain } from '../../src/lib/ruby';

const seen = new Map<string, { jp: string; word: string; reading: string; units: string[] }>();
for (const u of UNITS) {
  for (const w of u.vocab) {
    const hit = seen.get(w[0]);
    if (hit) { hit.units.push(unitLabel(u)); continue; }
    seen.set(w[0], { jp: w[0], word: plain(w[0]), reading: toHiragana(kana(w[0]).replace(/\*\*/g, '')), units: [unitLabel(u)] });
  }
}
const words = [...seen.values()];
writeFileSync(new URL('./.words.json', import.meta.url), JSON.stringify(words, null, 1));
console.log(`匯出 ${words.length} 個單字（課程單字共 ${UNITS.reduce((n, u) => n + u.vocab.length, 0)} 筆，重複的只查一次）`);

// 重音題對照用的字（不在課程裡）：另外查，結果寫成 PAIR_ACCENTS
const pairs = PITCH_PAIR_CANDIDATES.map((p) => ({ jp: p.other, word: plain(p.other), reading: toHiragana(kana(p.other)) }));
writeFileSync(new URL('./.pair-words.json', import.meta.url), JSON.stringify(pairs, null, 1));
console.log(`匯出 ${pairs.length} 個重音題對照用的字`);
