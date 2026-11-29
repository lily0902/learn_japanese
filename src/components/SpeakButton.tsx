import { useState, type MouseEvent } from 'react';
import { plain } from '../lib/ruby';
import { speak, speechSupported } from '../lib/speech';
import { Icon } from './Icon';
import { toast } from './Toast';

let warnedNoVoice = false;

/** 剛唸完同一句、幾秒內又按一次：改用慢速唸（不用另外多一顆按鈕） */
const SLOW_WITHIN = 6000;
let last = { text: '', at: 0 };

interface Props {
  text: string;
  /** 用假名唸（單字用） */
  useKana?: boolean;
  label?: string;
  className?: string;
}

export function SpeakButton({ text, useKana = false, label, className = '' }: Props) {
  const [speaking, setSpeaking] = useState(false);

  const play = async (e: MouseEvent) => {
    e.stopPropagation();
    if (!speechSupported) {
      toast('這個瀏覽器不支援語音朗讀，建議改用 Chrome 或 Edge');
      return;
    }
    if (!warnedNoVoice && window.speechSynthesis.getVoices().length > 0 &&
        !window.speechSynthesis.getVoices().some((v) => /^ja/i.test(v.lang))) {
      warnedNoVoice = true;
      toast('找不到日語語音，可能會唸不出來。到「設定」看怎麼安裝');
    }
    const slow = last.text === text && Date.now() - last.at < SLOW_WITHIN;
    setSpeaking(true);
    await speak(text, useKana, slow);
    setSpeaking(false);
    // 慢速唸完之後，下一次回到正常速度
    last = slow ? { text: '', at: 0 } : { text, at: Date.now() };
  };

  return (
    <button
      type="button"
      className={`icon-btn ${speaking ? 'speaking' : ''} ${className}`}
      onClick={play}
      aria-label={label ?? `播放「${plain(text)}」`}
      title="再按一次會放慢"
    >
      <Icon name="volume" />
    </button>
  );
}
