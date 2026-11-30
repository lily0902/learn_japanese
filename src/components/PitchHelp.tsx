import { useState, type Ref } from 'react';
import { ACCENTS } from '../data/accents';
import { ACCENT_HELP, type AccentType, MASU_EXAMPLE, PITCH_EXAMPLES } from '../lib/pitch';
import { kana } from '../lib/ruby';
import { Icon } from './Icon';
import { Pitch } from './Pitch';
import { SpeakButton } from './SpeakButton';

const KEY = 'nihongo-pitch-help';

/** 說明卡開著還是收起來（存在這台裝置；收起來之後，單字頁的提示裡會留一個連結可以再打開） */
export function usePitchHelp() {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(KEY) !== 'closed'; } catch { return true; }
  });
  const set = (value: boolean) => {
    setOpen(value);
    try {
      if (value) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, 'closed');
    } catch { /* 無痕模式存不了，就只在這次有效 */ }
  };
  return [open, set] as const;
}

/* 說明卡和精簡版共用的句子 */
const LEAD = '畫線的拍念高，沒畫線的念低。線從哪一拍開始，音就從那裡升高；線尾往下勾的地方，音就降下來。';
const NO_DATA = '完全沒有線的字，是還沒查到重音，不是全部念低。';
const PARTICLE_NOTE = '淡色的「が」是接在後面的助詞。平板和尾高單獨念聽起來一樣，接了助詞才分得出來。';
const MORA_NOTE = '一拍大約是一個假名：ゃ、ゅ、ょ 這些小字跟前面的字算同一拍，っ、ん、ー 各算一拍。';
const TYPES: AccentType[] = ['平板', '頭高', '中高', '尾高'];

/**
 * 「怎麼看高低線」：四種型各一個例子，配朗讀。
 * 平板和尾高的例子念的時候接「が」，降不降才聽得出來
 */
export function PitchHelp({ onClose, headingRef }: { onClose: () => void; headingRef?: Ref<HTMLHeadingElement> }) {
  return (
    <section className="pitch-help" aria-labelledby="pitch-help-title">
      <div className="ph-head">
        <h3 id="pitch-help-title" ref={headingRef} tabIndex={-1}>怎麼看高低線</h3>
        <button type="button" className="link-btn" onClick={onClose}>知道了，收起來</button>
      </div>
      <p className="ph-lead">{LEAD}{NO_DATA}</p>
      <ul className="ph-list">
        {PITCH_EXAMPLES.map((e) => (
          <li className="ph-item" key={e.word}>
            <Pitch reading={kana(e.word)} accent={ACCENTS[e.word]} particle={e.particle} className="ph-pitch" />
            <SpeakButton text={e.say} />
            <p className="ph-desc"><b>{e.type}</b>{ACCENT_HELP[e.type]}</p>
          </li>
        ))}
      </ul>
      <p className="ph-foot">{PARTICLE_NOTE}{MORA_NOTE}</p>
      <p className="ph-foot">
        〜ます 結尾的動詞，一律在「ま」之後降下
        {/* 括號和例子綁在一起，不要「（」掛在行尾、例子掉到下一行 */}
        <span className="ph-nowrap">
          （<Pitch reading={kana(MASU_EXAMPLE)} accent={ACCENTS[MASU_EXAMPLE]} showType={false} className="ph-inline" />）
        </span>
        ，所以卡片上不另外寫「中高」。
      </p>
      {/* 跟文法頁的「注意」同一種提醒，但不再包一層框：說明卡本身已經是一張卡 */}
      <p className="ph-tip">
        <Icon name="alert" />
        <span><b>台灣人常犯的錯　</b>日語的高低是整個字的旋律，每一拍只有高、低兩種，不會像中文的聲調那樣上揚或轉彎。「頭高」是第 1 拍的音比較高，不是念得比較重。</span>
      </p>
    </section>
  );
}

/** 精簡版：單字卡、聽音辨字旁邊的「怎麼看高低線？」，點開才顯示（完整的說明卡在單字頁） */
export function PitchLegend({ className }: { className?: string }) {
  return (
    <details className={className ? `pitch-legend ${className}` : 'pitch-legend'}>
      <summary>怎麼看高低線？</summary>
      <div className="pl-body">
        <p>{LEAD}</p>
        <ul>
          {TYPES.map((t) => <li key={t}><b>{t}</b>{ACCENT_HELP[t]}</li>)}
        </ul>
        <p>{PARTICLE_NOTE}{NO_DATA}</p>
      </div>
    </details>
  );
}
