import type { CSSProperties } from 'react';
import { ACCENTS } from '../data/accents';
import type { Vocab } from '../data/types';
import { ACCENT_HELP, describeAccent, isMasuForm, PARTICLE, pitchPattern, takesParticle } from '../lib/pitch';
import { kana, plain } from '../lib/ruby';
import { cx } from './Misc';

/**
 * 念法加上高低線：高的拍上面畫線，升高的地方畫一條直線，下降的地方往下勾。
 * 跟參考書的標法一樣，旁邊註明平板・頭高・中高・尾高。
 * particle：平板和尾高後面多畫一個淡色的「が」，接助詞時降不降才看得出來
 */
export function Pitch({ reading, accent, particle = false, showType = true, className }: {
  reading: string;
  accent: number;
  /** true：平板、尾高後面加淡色的「が」；'always'：每種型都加（聽音辨字的重音題，念的時候都接了「が」） */
  particle?: boolean | 'always';
  /** 旁邊寫不寫「中高」這類標籤（報讀文字照樣會說） */
  showType?: boolean;
  className?: string;
}) {
  const { morae, high, type } = pitchPattern(reading, accent);
  const last = morae.length - 1;
  const withParticle = particle === 'always' || (particle && (type === '平板' || type === '尾高'));
  // --n：一行要放幾個字（標題字上的線依實際寬度縮放字級，長的招呼語才不會被拆成兩行）
  const width = { '--n': reading.length + (withParticle ? 1 : 0) } as CSSProperties;
  return (
    <span
      role="img"
      className={cx('pitch', className, reading.length > 9 ? 'pitch-xlong' : reading.length > 7 && 'pitch-long')}
      style={width}
      aria-label={`重音：${reading}，${describeAccent(accent, morae.length)}`}
    >
      <span className="pitch-kana" lang="ja" aria-hidden="true">
        {morae.map((m, i) => (
          <span
            key={i}
            className={cx('pm', high[i] && 'hi', i > 0 && high[i] && !high[i - 1] && 'rise', accent > 0 && i === accent - 1 && 'drop')}
          >
            {m}
          </span>
        ))}
        {withParticle && (
          <span className={cx('pm', 'pm-particle', type === '平板' && 'hi', type === '平板' && !high[last] && 'rise')}>{PARTICLE}</span>
        )}
      </span>
      {showType && <span className="pitch-type" aria-hidden="true" title={ACCENT_HELP[type]}>{type}</span>}
    </span>
  );
}

/** 這個字有沒有查到重音（UniDic 和 Wiktionary 一致、〜ます形照規則推出來，或查過辭典） */
export function hasPitch(w: Vocab): boolean {
  return ACCENTS[w[0]] !== undefined;
}

/** 全假名的字（こちらこそ、はい）：高低線直接畫在標題字上，不用再多一列一樣的假名 */
export function isKanaWord(w: Vocab): boolean {
  return kana(w[0]) === plain(w[0]);
}

/** 單字的重音：有查到才顯示，沒有就什麼都不畫 */
export function WordPitch({ w, className }: { w: Vocab; className?: string }) {
  const accent = ACCENTS[w[0]];
  if (accent === undefined) return null;
  const reading = kana(w[0]).replace(/\*\*/g, '');
  return (
    <Pitch
      reading={reading}
      accent={accent}
      particle={takesParticle(w[2])}
      showType={!isMasuForm(reading, w[2])}
      className={className}
    />
  );
}
