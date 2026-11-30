/**
 * 聽音辨字的重音題：課程裡的字，配一個念法一樣、重音不同的字（あめ：雨／飴）。
 * 這裡只放候選和中文意思，重音不寫在這裡：由 scripts/accent/lookup.py 用 UniDic 和 Wiktionary 查，
 * 兩邊一致、而且兩個字的重音真的不同，才會出成題目（重音一樣的組合會自動略過）。
 *   word：課程裡的單字（Vocab 第一欄），意思用單字表的
 *   other：對照的字，zh 是它的意思（不在課程裡，只在這種題目出現）
 */
export const PITCH_PAIR_CANDIDATES: { word: string; other: string; zh: string }[] = [
  { word: '雨[あめ]', other: '飴[あめ]', zh: '糖果' },
  { word: '花[はな]', other: '鼻[はな]', zh: '鼻子' },
  { word: '箸[はし]', other: '橋[はし]', zh: '橋' },
  { word: '下[した]', other: '舌[した]', zh: '舌頭' },
  { word: '今[いま]', other: '居間[いま]', zh: '客廳、起居室' },
  { word: '歯[は]', other: '葉[は]', zh: '葉子' },
  { word: '二[に]', other: '荷[に]', zh: '貨物、行李' },
  { word: '雲[くも]', other: '蜘蛛[くも]', zh: '蜘蛛' },
];
