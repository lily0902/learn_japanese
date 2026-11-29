/*
 * 重音（東京腔）：資料只記重音核的位置（0 = 平板，n = 第 n 拍之後下降），高低從這裡算出來。
 * - 0 平板：第 1 拍低，後面都高，後面接的助詞也高
 * - 1 頭高：第 1 拍高，後面都低
 * - n 中高：第 1 拍低，第 2～n 拍高，之後低
 * - n = 拍數 尾高：字裡跟平板一樣，差在後面接的助詞會降下來
 */

const SMALL = /[ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]/;

/** 把念法切成拍：ゃゅょ 這些小字跟前一個字算同一拍；っ、ん、ー 各算一拍 */
export function morae(reading: string): string[] {
  const out: string[] = [];
  for (const c of reading) {
    if (SMALL.test(c) && out.length) out[out.length - 1] += c;
    else out.push(c);
  }
  return out;
}

export type AccentType = '平板' | '頭高' | '中高' | '尾高';

export function accentType(accent: number, moraCount: number): AccentType {
  if (accent === 0) return '平板';
  if (accent === 1) return '頭高';
  return accent >= moraCount ? '尾高' : '中高';
}

/** 每一拍是高（true）還是低 */
export function pitchPattern(reading: string, accent: number) {
  const m = morae(reading);
  const high = m.map((_, i) => (accent === 1 ? i === 0 : i > 0 && (accent === 0 || i < accent)));
  return { morae: m, high, type: accentType(accent, m.length) };
}
