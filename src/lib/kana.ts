import { KANJI_CLASS, kana, plain, rubyRe } from './ruby';

/* 羅馬拼音 → 平假名（沒有裝日文輸入法也能作答） */
const R: Record<string, string> = {
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ', ca: 'か', cu: 'く', co: 'こ',
  ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  sa: 'さ', si: 'し', shi: 'し', su: 'す', se: 'せ', so: 'そ',
  za: 'ざ', zi: 'じ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  ta: 'た', ti: 'ち', chi: 'ち', tu: 'つ', tsu: 'つ', te: 'て', to: 'と',
  da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
  ha: 'は', hi: 'ひ', hu: 'ふ', fu: 'ふ', he: 'へ', ho: 'ほ',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
  pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
  ya: 'や', yu: 'ゆ', yo: 'よ',
  ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
  la: 'ら', li: 'り', lu: 'る', le: 'れ', lo: 'ろ',
  wa: 'わ', wi: 'うぃ', we: 'うぇ', wo: 'を',
  sha: 'しゃ', shu: 'しゅ', she: 'しぇ', sho: 'しょ',
  cha: 'ちゃ', chu: 'ちゅ', che: 'ちぇ', cho: 'ちょ',
  ja: 'じゃ', ju: 'じゅ', je: 'じぇ', jo: 'じょ',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ',
  thi: 'てぃ', dhi: 'でぃ',
  xa: 'ぁ', xi: 'ぃ', xu: 'ぅ', xe: 'ぇ', xo: 'ぉ',
  xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', lya: 'ゃ', lyu: 'ゅ', lyo: 'ょ',
  xtu: 'っ', ltu: 'っ', xtsu: 'っ', ltsu: 'っ',
};
for (const [c, k] of [
  ['k', 'き'], ['g', 'ぎ'], ['n', 'に'], ['h', 'ひ'], ['b', 'び'], ['p', 'ぴ'], ['m', 'み'], ['r', 'り'],
  ['s', 'し'], ['z', 'じ'], ['j', 'じ'], ['t', 'ち'], ['c', 'ち'], ['d', 'ぢ'],
]) {
  R[c + 'ya'] = k + 'ゃ';
  R[c + 'yu'] = k + 'ゅ';
  R[c + 'yo'] = k + 'ょ';
}
const VOWELS = 'aiueo';
const PUNCT: Record<string, string> = { ',': '、', '.': '。', '?': '？', '!': '！', '-': 'ー', '~': '〜' };

/**
 * 邊打邊轉。final=true 時，結尾單獨的 n 也會轉成「ん」（送出答案時使用）。
 * 規則跟一般日文輸入法差不多：nn → ん、子音重複 → っ。
 * 課本的拼法也接受：nannin → なんにん（nn 後面接母音，第二個 n 屬於下一個音）、shimbun → しんぶん。
 * 邊打邊轉時，結尾的 nn 要先留著：還不知道下一個字母是不是母音，太早轉成ん，nannin 就會變成なんいん。
 */
export function romaToKana(input: string, final = false): string {
  const s = input;
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const lc = c.toLowerCase();
    if (!/[a-z]/i.test(c)) {
      out += PUNCT[c] ?? c;
      i++;
      continue;
    }
    const n1 = (s[i + 1] ?? '').toLowerCase();
    const n2 = (s[i + 2] ?? '').toLowerCase();
    if (lc === 'n') {
      if (n1 === "'") { out += 'ん'; i += 2; continue; }
      if (n1 === 'n') {
        if (!n2 && !final) { out += c + s[i + 1]; i += 2; continue; }
        out += 'ん'; i += (n2 && VOWELS.includes(n2)) || n2 === 'y' ? 1 : 2; continue;
      }
      if (!n1) { out += final ? 'ん' : c; i++; continue; }
      if (!VOWELS.includes(n1) && n1 !== 'y') { out += 'ん'; i++; continue; }
    }
    // 平文式羅馬拼音把 b、p、m 前面的ん寫成 m（shimbun、sammai）
    if (lc === 'm' && n1 && 'bpm'.includes(n1)) { out += 'ん'; i++; continue; }
    if (lc === n1 && /[bcdfghjkmpqrstvwxyz]/.test(lc)) { out += 'っ'; i++; continue; }
    if (lc === 't' && n1 === 'c' && n2 === 'h') { out += 'っ'; i++; continue; }
    let hit = false;
    for (let len = 4; len >= 1; len--) {
      const chunk = s.substr(i, len).toLowerCase();
      if (R[chunk]) { out += R[chunk]; i += len; hit = true; break; }
    }
    if (!hit) { out += c; i++; }
  }
  return out;
}

/** 片假名 → 平假名 */
export const toHiragana = (s: string) =>
  s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/**
 * 繁體中文字形 → 日文字形（學→学、歲→歳、驛→駅）。用中文輸入法打漢字、在索引用中文字查時，
 * 字其實對了，只是字形不同，不該當成錯。只收日文不用的字形，日文本來就有的字（機、着）不要放進來。
 */
const TRAD_PAIRS = `
  學学 會会 國国 來来 氣気 歲歳 驛駅 灣湾 號号 圖図 團団 圍囲 讀読 說説 寫写 聽聴 聲声 實実 寶宝
  錢銭 圓円 萬万 價価 賣売 單単 數数 樓楼 發発 經経 轉転 輕軽 對対 帶帯 應応 戰戦 擔担 澤沢 雜雑
  變変 戀恋 處処 歷歴 曆暦 歸帰 麵麺 鐵鉄 錄録 參参 縣県 區区 續続 壓圧 專専 屆届 廳庁 彈弾 德徳
  戶戸 收収 效効 條条 樣様 橫横 檢検 步歩 殘残 每毎 沒没 淺浅 溫温 濕湿 濟済 燒焼 爭争 狀状 獨独
  產産 當当 疊畳 盜盗 祕秘 禮礼 稅税 穩穏 窗窓 繪絵 繼継 罐缶 腦脳 與与 舉挙 莊荘 蟲虫 眾衆 裝装
  覺覚 覽覧 證証 豐豊 賴頼 贊賛 讚賛 辭辞 醉酔 釋釈 譯訳 擇択 閱閲 關関 險険 隨随 隱隠 靜静 顯顕
  驗験 髮髪 鹽塩 麥麦 黃黄 齒歯 齡齢 龍竜 傳伝 兒児 內内 兩両 劍剣 勞労 營営 榮栄 卷巻 嚴厳 壯壮
  壽寿 奧奥 姊姉 寢寝 寬寛 屬属 廢廃 徵徴 悅悦 惠恵 懷懐 戲戯 拔抜 據拠 斷断 晝昼 晚晩 歐欧 淚涙
  淨浄 爐炉 狹狭 獻献 盡尽 稱称 粹粋 絕絶 總総 縱縦 繩縄 膽胆 臟臓 臺台 舍舎 莖茎 藏蔵 虛虚 蠶蚕
  貓猫 辯弁 鄰隣 靈霊 餘余 騷騒 驅駆 黨党 齊斉 龜亀 讓譲 釀醸 孃嬢 剩剰 拜拝 搖揺 曉暁 渴渇 涉渉
  碎砕 踐践 綠緑 顏顔 默黙 黑黒 點点 舊旧 遲遅 邊辺 體体 樂楽 藥薬 醫医 畫画 廣広 擴拡 雙双 鄉郷
  絲糸 將将 獎奨 徑径 從従 滿満 惡悪 壞壊 歡歓 觀観 權権 勸勧 冰氷 雞鶏 鷄鶏 脫脱 銳鋭 裡裏 藝芸
  觸触 獵猟 殼殻 擊撃 稻稲 竊窃 齋斎 豬猪 吳呉 娛娯 滯滞 醬醤 鑄鋳
`;
const TRAD: Record<string, string> = Object.fromEntries(
  TRAD_PAIRS.trim().split(/\s+/).map((p) => [...p] as [string, string]),
);
export const toShinjitai = (s: string) => s.replace(/[㐀-鿿]/g, (c) => TRAD[c] ?? c);

/** 比對答案前的正規化：繁體字形轉日文字形、轉假名、片假名轉平假名、去掉空白與標點 */
export const normalize = (s: string) =>
  toHiragana(romaToKana(toShinjitai(s.normalize('NFKC')), true))
    .replace(/[\s。、，,.！？!?「」『』・]/g, '')
    .toLowerCase();

const HAS_KANJI = new RegExp(KANJI_CLASS);
export const hasKanji = (s: string) => HAS_KANJI.test(s);

/**
 * 看漢字就猜得到中文意思的單字（電車＝電車、学校＝學校、来ます＝來）：每個漢字都出現在中文解釋裡。
 * 對中文母語者，這種字考意思等於送分，單字卡改考念法。jp 是有振假名標記的日文，zh 是中文解釋。
 */
export function meaningFromKanji(jp: string, zh: string): boolean {
  const kanji = [...plain(jp)].filter((c) => HAS_KANJI.test(c));
  if (!kanji.length) return false;
  const meaning = toShinjitai(zh.replace(/（[^）]*）/g, ''));
  return kanji.every((c) => meaning.includes(c));
}

/**
 * 判斷打字題的答案：
 * - ok：假名對了；答案本身沒標讀音的（只能寫漢字），寫漢字也算對
 * - kanji：用漢字作答，字對了，但答案有標讀音，這題要考念法，請他改打假名（不算對也不算錯）
 * - wrong：答錯
 * written：作答的字形跟日文不同（打了「歲」），告訴他日文怎麼寫
 */
export function judgeAnswer(input: string, answers: string[]): { verdict: 'ok' | 'kanji' | 'wrong'; written?: string } {
  const n = normalize(input);
  if (!n) return { verdict: 'wrong' };
  if (answers.some((a) => normalize(kana(a)) === n)) return { verdict: 'ok' };
  const hit = answers.find((a) => normalize(plain(a)) === n);
  if (!hit) return { verdict: 'wrong' };
  if (!rubyRe().test(hit)) return { verdict: 'ok' };
  const raw = input.normalize('NFKC');
  return { verdict: 'kanji', written: toShinjitai(raw) !== raw ? plain(hit) : undefined };
}

/** 答案可以寫假名，也可以寫漢字（資料檢查用：兩種寫法都要認得出來） */
export const matchAnswer = (input: string, answers: string[]) => judgeAnswer(input, answers).verdict !== 'wrong';

/* ---------- 答錯時逐字對照 ---------- */

/** 一格：你打的字 u 和正確的字 a，少打或多打的那邊是空的 */
export interface DiffCol { u?: string; a?: string; same: boolean }
export interface KanaDiff { cols: DiffCol[]; tags: string[]; distance: number; user: string; answer: string }

const VOWEL_OF: Record<string, string> = {};
for (const [v, chars] of Object.entries({
  a: 'あかさたなはまやらわがざだばぱぁゃゎ',
  i: 'いきしちにひみりぎじぢびぴぃ',
  u: 'うくすつぬふむゆるぐずづぶぷぅゅ',
  e: 'えけせてねへめれげぜでべぺぇ',
  o: 'おこそとのほもよろをごぞどぼぽぉょ',
})) for (const c of chars) VOWEL_OF[c] = v;

const SMALL_PAIRS = ['ぁあ', 'ぃい', 'ぅう', 'ぇえ', 'ぉお', 'ゃや', 'ゅゆ', 'ょよ', 'ゎわ'];
const TAG_TEXT = {
  long: '長音（拉長的音）',
  sokuon: '促音「っ」',
  n: '「ん」',
  dakuten: '濁音、半濁音的點（゛゜）',
  small: '小字（ゃ・ゅ・ょ）',
} as const;

const hira = (c: string | undefined) => (c ? toHiragana(c) : '');
const noMarks = (c: string) => hira(c).normalize('NFD').replace(/[゙゚]/g, '');

/** 假名的母音（a・i・u・e・o）；ゃゅょ 算它們自己的母音。ん、っ、ー 沒有 */
export const vowelOf = (c: string | undefined): string | undefined => VOWEL_OF[hira(c)];

/** 接在 prev 後面的 c 是不是把前一個音拉長（おばあさん的あ、とうきょう的う、せんせい的い） */
export function isLong(c: string, prev: string | undefined) {
  if (c === 'ー') return true;
  const v = VOWEL_OF[hira(prev)];
  return (c === 'あ' && v === 'a') || (c === 'い' && (v === 'i' || v === 'e')) || (c === 'う' && (v === 'u' || v === 'o'))
    || (c === 'え' && v === 'e') || (c === 'お' && v === 'o');
}

/** 少打或多打一個字：是哪一類的音 */
function tagOfGap(c: string, prev: string | undefined): keyof typeof TAG_TEXT | null {
  const h = hira(c);
  if (h === 'っ') return 'sokuon';
  if (h === 'ん') return 'n';
  if (h === 'ゃ' || h === 'ゅ' || h === 'ょ') return 'small';
  return isLong(h, prev) ? 'long' : null;
}

/** 打錯一個字：是哪一類的音 */
function tagOfSwap(u: string, a: string, prevA: string | undefined): keyof typeof TAG_TEXT | null {
  const [hu, ha] = [hira(u), hira(a)];
  if (noMarks(hu) === noMarks(ha)) return 'dakuten';
  if ((hu === 'っ' && ha === 'つ') || (hu === 'つ' && ha === 'っ')) return 'sokuon';
  if (SMALL_PAIRS.some((p) => p.includes(hu) && p.includes(ha))) return 'small';
  if (hu === 'ん' || ha === 'ん') return 'n';
  if (isLong(ha, prevA) && isLong(hu, prevA)) return 'long';
  return null;
}

const cleanForDiff = (s: string) => s.normalize('NFKC').replace(/\*\*/g, '').replace(/[\s。、，,.！？!?「」『』・]/g, '');

/**
 * 你打的假名和正確念法逐字對齊（編輯距離），並說出差在哪一類音。
 * 片假名和平假名視為同一個字；answer 傳念法（kana() 之後的字串）。
 */
export function kanaDiff(input: string, answer: string): KanaDiff {
  const user = cleanForDiff(input);
  const ans = cleanForDiff(answer);
  const u = [...user];
  const a = [...ans];
  const eq = (x: string, y: string) => hira(x) === hira(y);
  const d = Array.from({ length: u.length + 1 }, (_, i) => Array.from({ length: a.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= u.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      d[i][j] = Math.min(d[i - 1][j - 1] + (eq(u[i - 1], a[j - 1]) ? 0 : 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
    }
  }
  const cols: DiffCol[] = [];
  let i = u.length;
  let j = a.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && eq(u[i - 1], a[j - 1]) && d[i][j] === d[i - 1][j - 1]) { cols.push({ u: u[i - 1], a: a[j - 1], same: true }); i--; j--; }
    else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + 1) { cols.push({ u: u[i - 1], a: a[j - 1], same: false }); i--; j--; }
    else if (j > 0 && d[i][j] === d[i][j - 1] + 1) { cols.push({ a: a[j - 1], same: false }); j--; }
    else { cols.push({ u: u[i - 1], same: false }); i--; }
  }
  cols.reverse();

  const tags = new Set<keyof typeof TAG_TEXT>();
  let prevU: string | undefined;
  let prevA: string | undefined;
  for (const c of cols) {
    if (!c.same) {
      const tag = c.u && c.a ? tagOfSwap(c.u, c.a, prevA) : c.a ? tagOfGap(c.a, prevA) : tagOfGap(c.u!, prevU);
      if (tag) tags.add(tag);
    }
    if (c.u) prevU = c.u;
    if (c.a) prevA = c.a;
  }
  return { cols, tags: [...tags].map((t) => TAG_TEXT[t]), distance: d[u.length][a.length], user, answer: ans };
}

/** 「3,600」「３６００円」「9時30分」「9時半」→ 只留下數字：3600、9/30 */
const digitGroups = (s: string) =>
  (s.normalize('NFKC').replace(/,/g, '').replace(/半/g, ':30').match(/\d+/g) ?? []).map(Number).join('/');

/** 數字題：只比對數字，「9:30」「9時30分」「9時半」都算對 */
export function matchDigits(input: string, answers: string[]): boolean {
  const n = digitGroups(input);
  return !!n && answers.some((a) => digitGroups(a) === n);
}
