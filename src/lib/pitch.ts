/*
 * 重音（東京腔）：資料只記重音核的位置（0 = 平板，n = 第 n 拍之後下降），高低從這裡算出來。
 * - 0 平板：第 1 拍低，後面都高，後面接的助詞也高
 * - 1 頭高：第 1 拍高，後面都低
 * - n 中高：第 1 拍低，第 2～n 拍高，之後低
 * - n = 拍數 尾高：單獨念跟平板一樣，差在後面接的助詞會降下來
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

/** 四種型的白話說明：術語是參考書的叫法，初學者要靠這句才看得懂 */
export const ACCENT_HELP: Record<AccentType, string> = {
  平板: '第 1 拍低，後面都高，接助詞也不降',
  頭高: '第 1 拍高，後面都低',
  中高: '第 1 拍低，升高之後在字中間降下來',
  尾高: '單獨念跟平板一樣，接助詞時才降下來',
};

/** 給報讀器的說明：不念原始數字，直接說在哪裡降 */
export function describeAccent(accent: number, moraCount: number): string {
  const type = accentType(accent, moraCount);
  if (type === '平板') return `${type}型，沒有降下`;
  return `${type}型，第 ${accent} 拍之後降下`;
}

/**
 * 平板和尾高單獨念聽起來一樣，接助詞才分得出來（はなが：鼻 平板不降、花 尾高降下）。
 * 名詞這類後面常接「が」的詞，畫線時在後面加一個淡色的「が」。
 * 數字不加：一路念下來「いちが／に／さんが」時有時無，反而像隨機
 */
export const PARTICLE = 'が';
export function takesParticle(pos?: string): boolean {
  return /^(名詞|代名詞)/.test(pos ?? '');
}

/** 要不要在後面加「が」：平板，或重音核在最後一拍（尾高，和只有一拍的頭高：歯 は↘が） */
export function showsParticle(accent: number, moraCount: number): boolean {
  return accent === 0 || accent === moraCount;
}

/**
 * 長的招呼語要換行時，在片語中間換（おはよう｜ございます），不要剩一個字掛在下一行。
 * 回傳可以換行的拍的位置，沒有就回傳 0
 */
export function phraseBreak(reading: string): number {
  const m = reading.match(/^(.+?)(ございます|ございました)$/);
  return m ? morae(m[1]).length : 0;
}

/**
 * 〜ます／〜ません／〜ました 的動詞：重音一律在「ま」（〜ません 在「せ」），全部都是中高。
 * 每張卡都寫「中高」沒有資訊量，卡片上不標型，改在說明卡裡講一次規則
 */
export function isMasuForm(reading: string, pos?: string): boolean {
  return /^動詞/.test(pos ?? '') && /(ます|ません|ました)$/.test(reading);
}
/** 說明卡裡講〜ます 規則用的例子（check-data 會檢查它真的在「ま」降下） */
export const MASU_EXAMPLE = '食[た]べます';

/** 「怎麼看高低線」說明卡的例子：每種型一個，都是課程裡有的字（重音從 ACCENTS 取，check-data 會檢查型對不對） */
export const PITCH_EXAMPLES: { word: string; type: AccentType; say: string; particle?: boolean }[] = [
  { word: 'ここ', type: '平板', say: 'ここが', particle: true },
  { word: 'はい', type: '頭高', say: 'はい' },
  { word: 'あなた', type: '中高', say: 'あなた' },
  { word: '花[はな]', type: '尾高', say: '花[はな]が', particle: true },
];
