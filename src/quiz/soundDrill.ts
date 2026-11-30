import { UNITS, wordKey, WORDS } from '../data';
import { ACCENTS, PAIR_ACCENTS } from '../data/accents';
import { PITCH_PAIR_CANDIDATES } from '../data/pitchPairs';
import type { QuestionWithId, Unit, Vocab } from '../data/types';
import { isLong, toHiragana, vowelOf } from '../lib/kana';
import { ACCENT_HELP, PARTICLE, pitchPattern } from '../lib/pitch';
import { shuffle } from '../lib/random';
import { kana, plain } from '../lib/ruby';

/*
 * 聽音辨字：從學過的單字變出「只差一個音」的假念法（きって／きて、おばあさん／おばさん、かいしゃ／がいしゃ），
 * 念正確的那個，選出聽到的是哪一個。專練中文母語者最容易聽漏的長音、促音和清濁。
 * 另外每輪有幾題重音題：念法一樣、只差在高低的兩個字（あめ：雨／飴），後面接「が」念，降不降才聽得出來。
 */

export const SOUND_SIZE = 10;
/** 一輪裡的重音題題數 */
export const ACCENT_QUESTIONS = 3;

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
  if (feature === 'long') return `「${longer}」有拉長的音，比「${shorter}」多一拍。長音聽起來像「多念一個字」的長度，不只是聲調。`;
  return `「${real}」和「${fake}」差在濁音點（゛）。濁音要讓喉嚨震動，中文沒有清濁的分別，這組特別容易聽錯。`;
}

/** 重音題的組合：課程裡的字和對照的字，重音都查到、而且真的不同的才出（候選在 data/pitchPairs.ts） */
export interface PitchPair {
  key: string; unit: Unit;
  a: { jp: string; zh: string; acc: number };
  b: { jp: string; zh: string; acc: number };
}
export const PITCH_PAIRS: PitchPair[] = PITCH_PAIR_CANDIDATES.flatMap((p) => {
  const unit = UNITS.find((u) => u.vocab.some((w) => w[0] === p.word));
  const w = unit?.vocab.find((v) => v[0] === p.word);
  const [a, b] = [ACCENTS[p.word], PAIR_ACCENTS[p.other]];
  if (!unit || !w || a === undefined || b === undefined || a === b) return [];
  return [{ key: wordKey(unit.id, w), unit, a: { jp: p.word, zh: w[1], acc: a }, b: { jp: p.other, zh: p.zh, acc: b } }];
});

const typeOf = (jp: string, acc: number) => pitchPattern(kana(jp), acc).type;

/** 重音題：隨機念其中一個，選項是兩個字（第一個是正確答案） */
function accentQuestion(p: PitchPair): QuestionWithId {
  const [said, other] = Math.random() < 0.5 ? [p.a, p.b] : [p.b, p.a];
  const [ts, to] = [typeOf(said.jp, said.acc), typeOf(other.jp, other.acc)];
  return {
    t: 's',
    id: `snd:acc:${p.key}`,
    unitId: p.unit.id,
    say: `${said.jp}${PARTICLE}`,
    o: [said.jp, other.jp],
    m: [said.zh, other.zh],
    pitch: [said.acc, other.acc],
    e: `「${plain(said.jp)}」是${ts}：${ACCENT_HELP[ts]}。「${plain(other.jp)}」是${to}：${ACCENT_HELP[to]}。` +
      '念法一樣，只差在高低，要連後面的「が」一起聽。',
  };
}

/**
 * 抽一輪題目。learnedKeys：學過的單字卡 key（state.srs 的 key）；學過的太少時，用預備課和前幾課的單字。
 * 每題先隨機挑一種音（促音、長音、清濁平均出現，免得清濁的變化太多、蓋過其他兩種），再挑一個變化。
 * 重音題先從學過的字裡挑，不夠再用其他組合補
 */
export function drawSounds(learnedKeys: string[]): QuestionWithId[] {
  const learned = new Set(learnedKeys);
  const pairs = [...shuffle(PITCH_PAIRS.filter((p) => learned.has(p.key))), ...shuffle(PITCH_PAIRS.filter((p) => !learned.has(p.key)))];
  const accentQs = pairs.slice(0, ACCENT_QUESTIONS).map(accentQuestion);

  let pool: { w: Vocab; unit: Unit }[] = learnedKeys.filter((k) => WORDS.has(k)).map((k) => WORDS.get(k)!);
  if (pool.length < 12) pool = UNITS.flatMap((unit) => unit.vocab.map((w) => ({ w, unit }))).slice(0, 60);
  const out: QuestionWithId[] = [];
  for (const { w, unit } of shuffle(pool)) {
    if (out.length >= SOUND_SIZE - accentQs.length) break;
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
  return shuffle([...out, ...accentQs]);
}
