import { useState, type Ref } from 'react';
import { ACCENTS } from '../data/accents';
import { ACCENT_HELP, MASU_EXAMPLE, PITCH_EXAMPLES } from '../lib/pitch';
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
      <p className="ph-lead">畫線的拍念高，沒畫線的念低；線往下勾的地方，音就降下來。</p>
      <ul className="ph-list">
        {PITCH_EXAMPLES.map((e) => (
          <li className="ph-item" key={e.word}>
            <Pitch reading={kana(e.word)} accent={ACCENTS[e.word]} particle={e.particle} className="ph-pitch" />
            <SpeakButton text={e.say} />
            <p className="ph-desc"><b>{e.type}</b>{ACCENT_HELP[e.type]}</p>
          </li>
        ))}
      </ul>
      <p className="ph-foot">淡色的「が」是接在後面的助詞。平板和尾高在字裡長得一樣，接了助詞才分得出來。</p>
      <p className="ph-foot ph-rule">
        〜ます 結尾的動詞，一律在「ま」之後降下
        <Pitch reading={kana(MASU_EXAMPLE)} accent={ACCENTS[MASU_EXAMPLE]} showType={false} className="ph-inline" />
        ，所以卡片上不另外寫「中高」。
      </p>
      <aside className="note">
        <Icon name="alert" />
        <p>
          <b>台灣人常犯的錯　</b>
          日語的高低是整個字的旋律，每一拍只有高、低兩種，不會像中文的聲調那樣上揚或轉彎。「頭高」是第 1 拍的音比較高，不是念得比較重。
        </p>
      </aside>
    </section>
  );
}
