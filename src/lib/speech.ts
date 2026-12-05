import { useSyncExternalStore } from 'react';
import { SPEAK_KANJI } from '../data/accents';
import { BLANK, kana, plain } from './ruby';

/* 瀏覽器內建的日語語音（Web Speech API） */

export const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

let voices: SpeechSynthesisVoice[] = [];
const listeners = new Set<() => void>();

function loadVoices() {
  if (!speechSupported) return;
  voices = window.speechSynthesis.getVoices().filter((v) => /^ja([-_]|$)/i.test(v.lang));
  listeners.forEach((l) => l());
}
if (speechSupported) {
  loadVoices();
  window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
}

/** 目前可用的日語語音（會隨瀏覽器載入而更新） */
export function useJapaneseVoices() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => voices,
  );
}

const VOICE_KEY = 'nihongo-voice';
export const getPreferredVoice = () => { try { return localStorage.getItem(VOICE_KEY) ?? ''; } catch { return ''; } };
export const setPreferredVoice = (uri: string) => { try { localStorage.setItem(VOICE_KEY, uri); } catch { /* ignore */ } };

function pickVoice(): SpeechSynthesisVoice | null {
  const chosen = voices.find((v) => v.voiceURI === getPreferredVoice());
  if (chosen) return chosen;
  return voices.find((v) => /Nanami|Google|Natural|Online|Kyoko|O-ren/i.test(v.name)) ?? voices[0] ?? null;
}

let rate = 0.9;
export const setSpeechRate = (r: number) => { rate = r; };

/**
 * 每次有人開始念或停止朗讀就加一。
 * 連續朗讀（全部播放、會話）用它判斷是不是被別的按鈕接手了：speak() 會先 cancel() 掉正在念的字，
 * 連續朗讀那邊只會看到「這個字結束了」，不看這個數字就會接著念下一個字，把別人剛開始念的切掉。
 */
let turn = 0;
export const speechTurn = () => turn;

/** 最近一次 speak() 的 Promise */
let latest: Promise<boolean> = Promise.resolve(true);

/** 等到沒有在念：等最近一次 speak() 念完；等的時候又有人開始念，就接著等那一個 */
export async function speechIdle() {
  let seen;
  do { seen = turn; await latest; } while (seen !== turn);
}

/** 慢速：設定的語速再放慢三分之一（0.9 → 0.6），聽長音、促音用 */
const slowRate = () => Math.max(0.4, rate * 0.65);

/**
 * 朗讀日文。useKana=true 時改用假名唸（單字單獨出現時，避免多音字唸錯）。
 * 例外是 SPEAK_KANJI 裡的單字：假名單獨念會配到別的同音字、念出別的重音（あめ：雨／飴），這些照樣念漢字。
 * slow=true 用慢速唸。回傳的 Promise 在唸完時 resolve。
 */
export function speak(text: string, useKana = false, slow = false): Promise<boolean> {
  return (latest = new Promise((resolve) => {
    turn++;
    if (!speechSupported) { resolve(false); return; }
    const synth = window.speechSynthesis;
    synth.cancel();
    const src = text.replaceAll(BLANK, '、').replace(/[→／]/g, '、');
    const asKana = useKana && !SPEAK_KANJI.has(text);
    const u = new SpeechSynthesisUtterance(asKana ? kana(src) : plain(src));
    u.lang = 'ja-JP';
    const v = pickVoice();
    if (v) u.voice = v;
    const r = slow ? slowRate() : rate;
    u.rate = r;
    let finished = false;
    const finish = (ok: boolean) => { if (!finished) { finished = true; resolve(ok); } };
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    // 有些瀏覽器不會觸發 onend，用計時器保底
    window.setTimeout(() => finish(true), 1500 + (plain(src).length * 260) / r);
    synth.speak(u);
  }));
}

export const stopSpeaking = () => { turn++; if (speechSupported) window.speechSynthesis.cancel(); };
