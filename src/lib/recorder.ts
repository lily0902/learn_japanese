import { useEffect, useRef, useState } from 'react';
import { stopSpeaking } from './speech';

/*
 * 錄下自己說的日文，跟範例對照著聽。錄音只放在這個頁面的記憶體裡：不存檔、不上傳，離開就沒了。
 */

export const recordSupported =
  typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/** idle：還沒錄；recording：錄音中；ready：錄好了可以聽；denied：沒有麥克風權限或沒有麥克風 */
export type RecState = 'idle' | 'recording' | 'ready' | 'denied';

/** 一句話錄太久多半是忘了按停止，自動停下來 */
const MAX_MS = 12000;

export function useRecorder() {
  const [state, setState] = useState<RecState>('idle');
  const rec = useRef<MediaRecorder | null>(null);
  const url = useRef<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const drop = () => {
    audio.current?.pause();
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  };

  const stop = () => {
    window.clearTimeout(timer.current);
    if (rec.current?.state === 'recording') rec.current.stop();
  };

  const start = async () => {
    if (!recordSupported || rec.current?.state === 'recording') return;
    stopSpeaking();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        drop();
        url.current = URL.createObjectURL(new Blob(chunks, { type: r.mimeType }));
        setState('ready');
      };
      rec.current = r;
      r.start();
      setState('recording');
      timer.current = window.setTimeout(stop, MAX_MS);
    } catch {
      setState('denied');
    }
  };

  const play = () => {
    if (!url.current) return;
    stopSpeaking();
    audio.current?.pause();
    audio.current = new Audio(url.current);
    void audio.current.play();
  };

  /** 換下一句時清掉：不留上一句的錄音 */
  const reset = () => {
    if (rec.current?.state === 'recording') {
      rec.current.onstop = () => rec.current?.stream.getTracks().forEach((t) => t.stop());
      stop();
    }
    drop();
    setState((s) => (s === 'denied' ? s : 'idle'));
  };

  useEffect(() => () => { reset(); }, []);

  return { state, start, stop, play, reset };
}

export type Recorder = ReturnType<typeof useRecorder>;
