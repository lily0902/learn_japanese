import { UNITS, wordKey, WORDS } from '../data';
import type { QuestionWithId, Unit, Vocab } from '../data/types';
import { isLong, toHiragana, vowelOf } from '../lib/kana';
import { shuffle } from '../lib/random';
import { kana } from '../lib/ruby';

/*
 * 聽音辨字：從學過的單字變出「只差一個音」的假念法（きって／きて、おばあさん／おばさん、かいしゃ／がいしゃ），
 * 唸正確的那個，選出聽到的是哪一個。專練中文母語者最容易聽漏的長音、促音和清濁。
 */

export const SOUND_SIZE = 10;

export type SoundFeature = 'sokuon' | 'long' | 'voiced';
export interface SoundPair { fake: string; feature: SoundFeature }

/** 促音可以加在這些音前面（か・さ・た・ぱ行） */
const SOKUON_BEFORE = 'かきくけこさしすせそたちつてとぱぴぷぺぽ';
/** 有濁音的清音（か・さ・た・は行） */
const VOICEABLE = 'かきくけこさしすせそたちつてとはひふへほ';
const SMALL = 'ゃゅょぁぃぅぇぉ';
/** 把前一個音拉長要加的假名（お段習慣寫成う：とうきょう） */
const LENGTHEN: Record<string, string> = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'う' };

const voice = (c: string) => (c + '゙').normalize('NFC');
const unvoice = (c: string) => c.normalize('NFD').replace('゙', '').normalize('NFC');
const toKatakana = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

/** 一個平假名念法能變出哪些只差一個音的假念法。katakana：原本是外來語，拉長用「ー」 */
export function soundVariants(reading: string, katakana = false): SoundPair[] {
  const cs = [...reading];
  const out: SoundPair[] = [];
  const without = (i: number) => [...cs.slice(0, i), ...cs.slice(i + 1)].join('');
  const insert = (i: number, c: string) => [...cs.slice(0, i), c, ...cs.slice(i)].join('');
  const swap = (i: number, c: string) => [...cs.slice(0, i), c, ...cs.slice(i + 1)].join('');
  // 句尾的「ます・です」這些不動，只在詞幹上變（「とめますう」「できまず」不像日文）
  const tail = reading.match(/(ませんでした|ました|ません|ます|です)$/);
  const end = cs.length - (tail ? [...tail[1]].length : 0);
  cs.forEach((c, i) => {
    if (i >= end) return;
    const prev = cs[i - 1];
    const next = cs[i + 1];
    // 促音：有就拿掉；沒有就在か・さ・た・ぱ行前面加一個（きて → きって）。長音後面不加（りょうっしん）
    if (c === 'っ') out.push({ fake: without(i), feature: 'sokuon' });
    else if (i > 0 && SOKUON_BEFORE.includes(c) && vowelOf(prev) && !isLong(prev, cs[i - 2])) {
      out.push({ fake: insert(i, 'っ'), feature: 'sokuon' });
    }
    // 長音：拿掉拉長的音（おばあさん → おばさん）；或在詞中間把一個音拉長（おばさん → おばあさん）。
    // 不拉長最後一個音、ん 和母音前面的音、和え段（「これえ」「なあん」「しょうらあい」不像日文）
    const v = vowelOf(c);
    const blocked = next === 'ん' || next === 'っ' || 'あいうえお'.includes(next) || SMALL.includes(next) || isLong(next, c);
    if (i > 0 && vowelOf(prev) && isLong(c, prev)) out.push({ fake: without(i), feature: 'long' });
    else if (v && i + 1 < end && (katakana || v !== 'e') && !blocked) {
      out.push({ fake: insert(i + 1, katakana ? 'ー' : LENGTHEN[v]), feature: 'long' });
    }
    // 清濁：か ↔ が
    if (VOICEABLE.includes(c)) out.push({ fake: swap(i, voice(c)), feature: 'voiced' });
    else if (unvoice(c) !== c && VOICEABLE.includes(unvoice(c))) out.push({ fake: swap(i, unvoice(c)), feature: 'voiced' });
  });
  return out.filter((p) => p.fake !== reading && !/^[っーゃゅょ]|っ$/.test(p.fake));
}

/** 單字的念法：只收純假名（片假名的外來語也收），太短太長的不收 */
function readingOf(w: Vocab): { hira: string; katakana: boolean } | null {
  const r = kana(w[0]).replace(/\*\*/g, '');
  const katakana = /^[ァ-ヶー]+$/.test(r);
  const hira = toHiragana(r);
  if (!/^[ぁ-ゖー]+$/.test(hira)) return null;
  const n = [...hira].length;
  return n >= 2 && n <= 8 ? { hira, katakana } : null;
}

/** 念法 → 中文意思：假念法剛好是另一個單字時（おばさん），也把意思標出來 */
const MEANING = new Map<string, string>();
for (const u of UNITS) for (const w of u.vocab) {
  const r = readingOf(w);
  if (r && !MEANING.has(r.hira)) MEANING.set(r.hira, w[1]);
}

function explain(real: string, fake: string, feature: SoundFeature): string {
  const [longer, shorter] = [...real].length > [...fake].length ? [real, fake] : [fake, real];
  if (feature === 'sokuon') return `「${longer}」有促音「っ」，中間要停一拍，比「${shorter}」多一拍。`;
  if (feature === 'long') return `「${longer}」有拉長的音，比「${shorter}」多一拍。長音聽起來像「多唸一個字」的長度，不只是聲調。`;
  return `「${real}」和「${fake}」差在濁音點（゛）。濁音要讓喉嚨震動，中文沒有清濁的分別，這組特別容易聽錯。`;
}

/**
 * 抽一輪題目。learnedKeys：學過的單字卡 key（state.srs 的 key）；學過的太少時，用預備課和前幾課的單字。
 * 每題先隨機挑一種音（促音、長音、清濁平均出現，免得清濁的變化太多、蓋過其他兩種），再挑一個變化。
 */
export function drawSounds(learnedKeys: string[]): QuestionWithId[] {
  let pool: { w: Vocab; unit: Unit }[] = learnedKeys.filter((k) => WORDS.has(k)).map((k) => WORDS.get(k)!);
  if (pool.length < 12) pool = UNITS.flatMap((unit) => unit.vocab.map((w) => ({ w, unit }))).slice(0, 60);
  const out: QuestionWithId[] = [];
  for (const { w, unit } of shuffle(pool)) {
    if (out.length >= SOUND_SIZE) break;
    const r = readingOf(w);
    if (!r) continue;
    const variants = soundVariants(r.hira, r.katakana);
    const features = [...new Set(variants.map((v) => v.feature))];
    if (!features.length) continue;
    const feature = shuffle(features)[0];
    const pick = shuffle(variants.filter((v) => v.feature === feature))[0];
    const show = (s: string) => (r.katakana ? toKatakana(s) : s);
    const [real, fake] = [show(r.hira), show(pick.fake)];
    out.push({
      t: 's',
      id: `snd:${wordKey(unit.id, w)}`,
      unitId: unit.id,
      say: real,
      o: [real, fake],
      m: [w[1], MEANING.get(pick.fake) ?? ''],
      e: explain(real, fake, feature),
    });
  }
  return out;
}
