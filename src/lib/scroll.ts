import { useLayoutEffect } from 'react';

/*
 * 頁面上次看到的位置（key → scrollY），只記在這次開啟期間。
 * 記位置的頁面自己決定進來時捲到哪，Layout 換頁時不會幫它們捲回頂端
 */
const memo = new Map<string, number>();

/** 自己處理捲動的頁面：課程頁、目錄 */
export const OWN_SCROLL = /^\/(unit\/|toc$)/;

export const savedScroll = (key: string) => memo.get(key);

/**
 * 邊捲邊記，key 是 null 就不記。用 layout effect 是為了在內容換掉的同一刻就拿掉監聽，
 * 不然瀏覽器因為頁面變短而自動修正的捲動位置，會被記到上一個 key
 */
export function useRememberScroll(key: string | null) {
  useLayoutEffect(() => {
    if (key === null) return;
    const save = () => memo.set(key, window.scrollY);
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, [key]);
}
