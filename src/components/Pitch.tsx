import type { CSSProperties, ReactNode } from 'react';
import { ACCENTS } from '../data/accents';
import type { Vocab } from '../data/types';
import {
  ACCENT_HELP, type AccentType, describeAccent, isMasuForm, PARTICLE, phraseBreak, pitchPattern, showsParticle, takesParticle,
} from '../lib/pitch';
import { kana, plain } from '../lib/ruby';
import { cx } from './Misc';

/**
 * 念法加上高低線，跟 NHK 辭典的標法一樣：高的拍上面畫線，線從哪一拍開始就是從那裡升高，
 * 下降的地方往下勾。旁邊註明平板・頭高・中高・尾高。
 * particle：平板和尾高後面多畫一個淡色的「が」，接助詞時降不降才看得出來
 */
export function Pitch({ reading, accent, particle = false, showType = true, hidden = false, className }: {
  reading: string;
  accent: number;
  /** true：平板、尾高（和一拍的頭高）後面加淡色的「が」；'always'：每種型都加（聽音辨字的重音題，念的時候都接了「が」） */
  particle?: boolean | 'always';
  /** 旁邊寫不寫「中高」這類標籤（報讀文字照樣會說） */
  showType?: boolean;
  /** 讀音被遮住時，報讀器也不要念出來 */
  hidden?: boolean;
  className?: string;
}) {
  const { morae, high, type } = pitchPattern(reading, accent);
  const withParticle = particle === 'always' || (particle && showsParticle(accent, morae.length));
  const marks = morae.map((m, i) => (
    <span key={i} className={cx('pm', high[i] && 'hi', accent > 0 && i === accent - 1 && 'drop')}>{m}</span>
  ));
  // 平板後面的助詞是高的（只有一拍的 葉 也是：は 低、が 高）；其他型接助詞都已經降下來了
  if (withParticle) marks.push(<span key="p" className={cx('pm', 'pm-particle', accent === 0 && 'hi')}>{PARTICLE}</span>);
  // 長的招呼語分成兩段（おはよう｜ございます）：要換行時只在中間換
  const cut = phraseBreak(reading);
  const chunks: ReactNode[][] = cut ? [marks.slice(0, cut), marks.slice(cut)] : [marks];
  // --n：一行最多放幾個字（標題字上的線依實際寬度縮放字級）。算的是字數不是拍數：「しゃ」是一拍，但佔兩個字寬
  const chars = (from: number, to: number) => morae.slice(from, to).join('').length;
  const counts = cut ? [chars(0, cut), chars(cut, morae.length)] : [reading.length];
  counts[counts.length - 1] += withParticle ? 1 : 0;
  const width = { '--n': Math.max(...counts) } as CSSProperties;
  return (
    <span
      role="img"
      className={cx('pitch', className, reading.length > 9 ? 'pitch-xlong' : reading.length > 7 && 'pitch-long')}
      style={width}
      aria-label={`重音：${reading}，${describeAccent(accent, morae.length)}`}
      aria-hidden={hidden || undefined}
    >
      <span className="pitch-kana" lang="ja" aria-hidden="true">
        {chunks.length > 1 ? chunks.map((c, i) => <span key={i} className="pitch-chunk">{c}</span>) : marks}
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

const readingOf = (w: Vocab) => kana(w[0]).replace(/\*\*/g, '');

/** 卡片上要寫的型名；沒有重音資料、或〜ます 形（一律中高，不另外寫）時是 null */
export function wordAccentType(w: Vocab): AccentType | null {
  const accent = ACCENTS[w[0]];
  if (accent === undefined || isMasuForm(readingOf(w), w[2])) return null;
  return pitchPattern(readingOf(w), accent).type;
}

/**
 * 單字的重音：有查到才顯示，沒有就什麼都不畫。
 * showType：單字卡格線把型名改寫在詞性那一行（固定一個位置），這裡就不畫
 */
export function WordPitch({ w, className, showType, hidden }: { w: Vocab; className?: string; showType?: boolean; hidden?: boolean }) {
  const accent = ACCENTS[w[0]];
  if (accent === undefined) return null;
  const reading = readingOf(w);
  return (
    <Pitch
      reading={reading}
      accent={accent}
      particle={takesParticle(w[2])}
      showType={showType ?? !isMasuForm(reading, w[2])}
      hidden={hidden}
      className={className}
    />
  );
}
