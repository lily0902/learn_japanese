import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { renderRich } from '../components/Jp';
import { coverProps, cx, FalseFriend, VocabCoverToggles, wait } from '../components/Misc';
import { hasPitch, isKanaWord, wordAccentType, WordPitch } from '../components/Pitch';
import { PitchHelp, usePitchHelp } from '../components/PitchHelp';
import { SpeakButton } from '../components/SpeakButton';
import { toast } from '../components/Toast';
import type { Vocab } from '../data/types';
import { kana, plain } from '../lib/ruby';
import { speak, speechSupported, speechTurn, stopSpeaking } from '../lib/speech';
import type { StepProps } from '../pages/UnitPage';
import { addUnitCards } from '../state/actions';
import { useAppState } from '../state/store';

/** 依序朗讀一串單字：playing 是念到第幾個（-1 代表沒在播放），toggle 開始或停止 */
export function usePlayAll(words: Vocab[]) {
  const [playing, setPlaying] = useState(-1);
  const run = useRef(0);

  useEffect(() => () => { run.current++; stopSpeaking(); }, []);

  const toggle = async () => {
    const id = ++run.current;
    if (playing >= 0) { stopSpeaking(); setPlaying(-1); return; }
    if (!speechSupported) { toast('這個瀏覽器不支援語音朗讀'); return; }
    let mine = 0;
    // 按了停止、離開頁面，或別的按鈕開始念（例如點了某張卡的喇叭）：全部播放就停在這裡，不要接著念下一個字把它切掉
    const interrupted = () => {
      if (run.current !== id) return true;
      if (speechTurn() === mine) return false;
      setPlaying(-1);
      return true;
    };
    for (let i = 0; i < words.length; i++) {
      setPlaying(i);
      const said = speak(words[i][0], true);
      mine = speechTurn();
      await said;
      if (interrupted()) return;
      await wait(350);
      if (interrupted()) return;
    }
    setPlaying(-1);
  };

  return { playing, toggle };
}

/** 單字卡片（遮住中文時點一下顯示）；extra 會接在詞性後面，fresh 標出內容更新補的單字 */
export function VocabCard({ w, active = false, fresh = false, extra }: {
  w: Vocab;
  active?: boolean;
  fresh?: boolean;
  extra?: ReactNode;
}) {
  const { settings } = useAppState();
  const [show, setShow] = useState(false);
  const toggle = () => setShow((v) => !v);
  const ref = useRef<HTMLLIElement>(null);
  const note = fresh ? <span className="new-tag">更新</span> : extra;
  // 讀音看不到（開了遮住讀音，或整站關了振假名）：點卡片會顯示讀音，鍵盤停在日文上；只遮中文時停在中文上。一張卡只留一個 Tab 停留點
  const readingHidden = kana(w[0]) !== plain(w[0]) && (settings.hideKana || !settings.furi);
  // 全假名的字，高低線直接畫在標題字上；漢字的字保留振假名，高低線另外一列
  const onWord = isKanaWord(w) && hasPitch(w);
  // 型名固定寫在詞性那一行（名詞・平板），不跟在線的旁邊：四欄的格線裡有時放得下、有時換行，位置會亂跳
  const type = wordAccentType(w);
  const pos = [w[2], type].filter(Boolean).join('・');

  // 全部播放時，畫面跟著念到的字走
  useEffect(() => {
    if (!active) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  }, [active]);

  return (
    <li ref={ref} className={`vcard ${show ? 'show' : ''} ${active ? 'active' : ''} ${fresh ? 'fresh' : ''}`} onClick={toggle}>
      {/* 整張卡都能點；鍵盤則是 Tab 到被遮住的部分（卡片裡還有發音按鈕，不能把整張卡做成按鈕） */}
      <div className="v-jp" lang="ja" {...coverProps(readingHidden, show, toggle)}>
        {onWord ? <WordPitch w={w} className="on-word" showType={false} /> : renderRich(w[0])}
      </div>
      {!onWord && <WordPitch w={w} className="v-acc" showType={false} hidden={readingHidden && !show} />}
      <div className="v-zh" {...coverProps(settings.hideZh && !readingHidden, show, toggle)}>{w[1]}</div>
      {(pos || note) && <div className="v-pos">{pos}{pos && note && '・'}{note}</div>}
      {/* 遮住中文時只留「≠中文」標籤當提醒，說明會洩漏意思，翻開才顯示 */}
      {w[3] && <FalseFriend text={w[3]} className="v-ff" />}
      <SpeakButton text={w[0]} useKana />
    </li>
  );
}

export function VocabStep({ unit, done, complete, next, fresh }: StepProps) {
  const { settings } = useAppState();
  const { playing, toggle } = usePlayAll(unit.vocab);
  // 這課有畫高低線的字，才放「怎麼看高低線」；收起來之後焦點移到再打開的連結，打開時移到說明卡標題
  const withPitch = unit.vocab.some(hasPitch);
  const [helpOpen, setHelpOpen] = usePitchHelp();
  const helpHead = useRef<HTMLHeadingElement>(null);
  const helpLink = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<'head' | 'link' | null>(null);
  useEffect(() => {
    if (focusAfter.current === 'head') helpHead.current?.focus();
    if (focusAfter.current === 'link') helpLink.current?.focus();
    focusAfter.current = null;
  }, [helpOpen]);
  const openHelp = (value: boolean) => {
    focusAfter.current = value ? 'head' : 'link';
    setHelpOpen(value);
  };

  const finish = () => {
    if (!done) {
      const added = addUnitCards(unit);
      complete();
      toast(added ? `已加入 ${added} 張單字卡，之後會在「複習」出現` : '單字步驟完成');
    }
    next();
  };

  return (
    <>
      <div className="sec-head">
        <h2><span className="sec-no">1</span>單字</h2>
        <VocabCoverToggles />
      </div>
      <p className="hint">
        點 <Icon name="volume" className="ic-sm" /> 聽發音。開啟「遮住讀音」或「遮住中文」可以自我測驗，點卡片就會顯示答案。
        {withPitch && !helpOpen && (
          <button type="button" ref={helpLink} className="link-btn hint-link" onClick={() => openHelp(true)}>怎麼看高低線？</button>
        )}
      </p>
      {withPitch && helpOpen && <PitchHelp headingRef={helpHead} onClose={() => openHelp(false)} />}
      <ul className={cx('vocab-grid', settings.hideZh && 'zh-cover', settings.hideKana && 'kana-cover')}>
        {unit.vocab.map((w, i) => <VocabCard key={w[0]} w={w} active={playing === i} fresh={fresh.includes(w[0])} />)}
      </ul>
      <div className="step-foot">
        <button type="button" className="btn" onClick={toggle}>
          <Icon name={playing >= 0 ? 'stop' : 'play'} />
          {playing >= 0 ? '停止播放' : '全部播放'}
        </button>
        <button type="button" className="btn primary" onClick={finish}>
          {done ? '下一步：文法' : '讀完了，加入單字卡'}
          <Icon name="arrowRight" />
        </button>
      </div>
    </>
  );
}
