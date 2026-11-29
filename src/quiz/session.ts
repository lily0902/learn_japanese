import type { QuestionWithId } from '../data/types';

/*
 * 做到一半的練習：存在這台裝置的 localStorage（不同步），回到同一課的練習時接著做。
 * 只在換到下一題時存，所以離開時正在做的那一題，回來會重新出一次。
 */

export interface SavedQuiz {
  /** 這一輪的題目順序（含複習前面的課抽到的題目） */
  ids: string[];
  /** 下一題要做第幾題 */
  idx: number;
  score: number;
  wrong: string[];
}

const PREFIX = 'nihongo-quiz:';

export function loadQuiz(key: string): SavedQuiz | null {
  try {
    const v = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null');
    if (!v || !Array.isArray(v.ids) || typeof v.idx !== 'number' || v.idx <= 0 || v.idx >= v.ids.length) return null;
    return { ids: v.ids, idx: v.idx, score: Number(v.score) || 0, wrong: Array.isArray(v.wrong) ? v.wrong : [] };
  } catch {
    return null;
  }
}

export function saveQuiz(key: string, v: SavedQuiz) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(v)); } catch { /* 無痕模式：照常運作但不保存 */ }
}

export function clearQuiz(key: string) {
  try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ }
}

/** 存檔的題目跟這次的題目一樣，才能接著做（課程內容改過就從頭來） */
export function resumable(saved: SavedQuiz | null, questions: QuestionWithId[]): saved is SavedQuiz {
  return !!saved && saved.ids.join('\n') === questions.map((q) => q.id).join('\n');
}
