import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { setSetting } from '../state/actions';
import { useAppState } from '../state/store';
import { Icon } from './Icon';

/** 參考書風格的印章 */
export function Hanko({ children, size = '', animate = false, label }: {
  children: ReactNode;
  size?: '' | 'sm' | 'big';
  animate?: boolean;
  label?: string;
}) {
  return (
    <span
      className={`hanko ${size} ${animate ? 'stamp-in' : ''}`}
      lang="ja"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <span>{children}</span>
    </span>
  );
}

/** 開啟「遮住中文」時，被遮住的中文要能用鍵盤翻開：Tab 得到，按 Enter 或空白鍵切換。沒遮住時不加，免得多一堆 Tab 停留點 */
export function coverProps(covered: boolean, shown: boolean, toggle: () => void) {
  if (!covered) return {};
  return {
    role: 'button',
    tabIndex: 0,
    'aria-pressed': shown,
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      toggle();
    },
  } as const;
}

/** 中文翻譯：開啟「遮住中文」時會模糊，點一下（或用鍵盤）顯示 */
export function Zh({ children, className = '' }: { children: ReactNode; className?: string }) {
  const { settings } = useAppState();
  const [show, setShow] = useState(false);
  const toggle = () => setShow((v) => !v);
  return (
    <p className={`${className} ${show ? 'show' : ''}`} onClick={toggle} {...coverProps(settings.hideZh, show, toggle)}>
      {children}
    </p>
  );
}

/** 漢字跟中文一樣、意思不同的提醒（Vocab 第四欄） */
export function FalseFriend({ text, className }: { text: string; className: string }) {
  return (
    <span className={className}>
      <span className="ff-tag">≠中文</span>
      <span className="ff-text">{text}</span>
    </span>
  );
}

const COVERS = {
  zh: { key: 'hideZh', label: '遮住中文' },
  kana: { key: 'hideKana', label: '遮住讀音' },
} as const;

/** 自我測驗的開關：遮住中文（例句、會話也適用）或遮住讀音（只有單字表） */
export function CoverToggle({ what = 'zh' }: { what?: keyof typeof COVERS }) {
  const { settings } = useAppState();
  const { key, label } = COVERS[what];
  return (
    <button
      type="button"
      className="toggle-btn"
      aria-pressed={settings[key]}
      onClick={() => setSetting(key, !settings[key])}
    >
      <Icon name="eye" className="ic-sm" />
      {label}
    </button>
  );
}

/** 單字表的兩個遮住開關 */
export function VocabCoverToggles() {
  return (
    <div className="cover-tools">
      <CoverToggle what="kana" />
      <CoverToggle />
    </div>
  );
}

/** 鍵盤快捷鍵（在輸入框裡打字時不觸發） */
export function useKey(handler: (e: KeyboardEvent) => void, active = true) {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      ref.current(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}

/**
 * 焦點是不是掉了：在 body 上，或還停在已經 disabled／被移除的元素上
 * （瀏覽器要到下一次重繪才會把焦點移到 body，effect 跑的時候常常還沒移）
 */
export function focusLost() {
  const a = document.activeElement as HTMLButtonElement | null;
  return !a || a === document.body || !a.isConnected || a.disabled === true;
}

/** 按下的按鈕變成 disabled 或消失時，焦點會掉到 body，用鍵盤的人就得從頁首重新 Tab。焦點掉了才接住 */
export function rescueFocus(...areas: (HTMLElement | null)[]) {
  if (!focusLost()) return;
  for (const area of areas) {
    const el = area?.querySelector<HTMLElement>('button:not(:disabled)');
    if (el) { el.focus({ preventScroll: true }); return; }
  }
}

export const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');
