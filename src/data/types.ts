import type { StepKey } from '../state/types';

/**
 * 課程資料格式
 * - 日文用「漢字[讀音]」標振假名，例如：食[た]べます
 * - 選項陣列（o）的第一個永遠是正確答案，畫面上會自動打亂順序
 * - **文字** 會顯示成螢光筆重點；（　）會顯示成填空底線
 */

/**
 * [日文, 中文, 詞性, 跟中文不一樣]
 * 第四欄：漢字跟中文一樣、意思卻不同的字（娘、丈夫、勉強），寫一句提醒，
 * 例如「中文的『娘』是媽媽；日文是女兒。」卡片上會標「≠中文」。
 */
export type Vocab = [jp: string, zh: string, pos?: string, ff?: string];

/**
 * 說明裡的對照表，例如動詞的四種變化。比一串「A（意思）、B（意思）…」好掃讀。
 * 格子是 [日文, 中文]：日文裡的 **重點** 會用藍字標出（變化的語尾、句子的焦點），中文跟著「遮住中文」一起遮。
 * 欄、列標題是中文，夾在裡面的假名會換日文字體。
 * 列標題可以全部留空（不要列標題那一欄）；中文可以留空（只顯示日文，例如家人稱呼對照）。
 * 手機上列標題會移到那一列上方，表格才放得下兩欄日文。
 */
export interface GrammarTable {
  /** 欄標題 */
  cols: string[];
  /** [列標題, 這一列每一欄的格子] */
  rows: [head: string, cells: [jp: string, zh: string][]][];
}

export interface GrammarPoint {
  /** 句型標題：日文要標讀音（沒標讀音的漢字會用中文字體顯示，例如「名詞」「動詞」這種說明用的詞） */
  t: string;
  /** 標題是中文的文法術語時，日文怎麼說：辞書形[じしょけい] */
  jt?: string;
  /** 意思 */
  m: string;
  /** 接續公式 */
  f: string;
  /** 說明段落：一段一個字串，也可以穿插對照表。只放這課就要懂的，一段講一件事 */
  d: (string | GrammarTable)[];
  /** 補充說明：預設收起來。現在用不到、但想知道再點開的背景知識，t 是點開的標題 */
  more?: { t: string; d: string[] };
  /** 例句 [日文, 中文] */
  ex: [string, string][];
  /** 注意／台灣人常犯的錯 */
  n?: string;
  /** 小試身手（o[0] 是正確答案） */
  c?: {
    q: string;
    /** 選項，第一個是正確答案 */
    o: string[];
    /** 答對後的說明 */
    e?: string;
    /** 選錯時的說明，依序對應 o[1]、o[2]…（說「為什麼不對」，不要直接說出正確答案） */
    w?: string[];
  };
}

/** 會話選項：[日文, 中文, 選錯時的說明]（第一個是正確的） */
export type Choice = [jp: string, zh: string, fb?: string];

/** 會話的一句：一般台詞 [角色, 日文, 中文]，或輪到你選擇 [角色, 選項們] */
export type Line = [speaker: string, jp: string, zh: string] | [speaker: string, choices: Choice[]];

export interface Dialogue {
  scene: string;
  roles: Record<string, string>;
  /** 你扮演的角色代號 */
  you: string;
  lines: Line[];
}

export type Question =
  /** 選擇題（qz：題目是中文夾雜日文；oz：選項是中文。兩者都是程式自動轉出來的題目用的） */
  | { t: 'c'; q: string; zh?: string; o: string[]; e?: string; qz?: boolean; oz?: boolean }
  /** 聽力題：選中文意思 */
  | { t: 'l'; say: string; o: string[]; e?: string }
  /** 句子重組：w 是正確順序，alt 是其他也正確的順序 */
  | { t: 'o'; zh: string; w: string[]; alt?: string[][]; e?: string }
  /** 打字題：a 是所有可接受的答案（say：先朗讀這句再作答；num：用阿拉伯數字作答，只比對數字） */
  | { t: 'i'; zh: string; q: string; a: string[]; e?: string; say?: string; num?: boolean }
  /**
   * 聽音辨字（程式從單字變出來，不寫在課程資料裡）：聽 say，選出聽到的假名，o[0] 是正確的。
   * m 是各選項的中文意思（假的念法沒有意思，留空字串）
   */
  /** 聽音辨字。pitch：重音題才有，每個選項的重音（選項念法一樣，只差在高低；say 會多接一個「が」） */
  | { t: 's'; say: string; o: string[]; m: string[]; e?: string; pitch?: number[] };

export interface Unit {
  id: number;
  /** 預備課的編號（1–3）：排在第 1 課前面，不算進綜合測驗 */
  prep?: number;
  level: 'N5' | 'N4';
  title: string;
  zh: string;
  goal: string;
  vocab: Vocab[];
  grammar: GrammarPoint[];
  dialogue: Dialogue;
  practice: Question[];
}

/** word：自動產生的單字題對應的單字卡 key */
export type QuestionWithId = Question & { id: string; unitId: number; word?: string };

/** 綜合測驗：每 5 課一份 */
export interface Exam {
  id: number;
  units: Unit[];
}

/** 數字卡卡背的對照：另一張數字卡的 show，或不在牌組裡的念法 [念法, 中文, 教它的課號] */
export type Contrast = string | [reading: string, zh: string, unitId: number];

/** 數字卡：特殊念法的數字，看數字說念法 */
export interface NumberCard {
  /** 卡片正面：8歳、3,000 */
  show: string;
  /** 正面的小字提示，也是別張卡對照時顯示的意思：8 歲、三千 */
  zh: string;
  /** 類別，也是主題頁的分區：日期、年齡 */
  kind: string;
  /** 可接受的念法，第一個最常用（朗讀用它） */
  readings: string[];
  /** 教這個念法的課號：讀完那課的文法才加入 */
  unitId: number;
  /** 容易搞混的念法，教過才顯示 */
  vs?: Contrast[];
  /** 補充說明 */
  note?: string;
}

/** 主題單字表：查詢用的參考資料，不是課程（不進單字卡、不出題） */
export interface Topic {
  /** 網址用的代號：#/index/topics/color */
  id: string;
  name: string;
  /** 一兩句使用提示 */
  desc: string;
  /** 依 words 的第三欄分區顯示，第三欄就不再標在每張卡上 */
  grouped?: boolean;
  words: Vocab[];
}

/** 內容更新：補充已上線的課程內容時加一筆，學完的人才會被提醒回去看 */
export interface ContentUpdate {
  /** 「看過了」靠它對應：不能重複，寫好就不再改 */
  id: number;
  /** 補充的日期 YYYY-MM-DD：這天或更早完成這個步驟的才提醒 */
  date: string;
  /** 課號 */
  unit: number;
  step: StepKey;
  /** 補了什麼，顯示在首頁和課頁 */
  text: string;
  /** 被補充的項目（文法點的 t、單字的日文）：連結會捲到第一個，看過之前保持標亮。會話和練習不用填 */
  at?: string[];
}
