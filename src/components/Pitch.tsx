import { ACCENTS } from '../data/accents';
import type { Vocab } from '../data/types';
import { pitchPattern } from '../lib/pitch';
import { kana } from '../lib/ruby';
import { cx } from './Misc';

/**
 * 念法加上高低線：高的拍上面畫線，升高的地方畫一條直線，下降的地方往下勾。
 * 跟參考書的標法一樣，旁邊註明平板・頭高・中高・尾高
 */
export function Pitch({ reading, accent, className }: { reading: string; accent: number; className?: string }) {
  const { morae, high, type } = pitchPattern(reading, accent);
  return (
    <span
      className={cx('pitch', className, reading.length > 9 ? 'pitch-xlong' : reading.length > 7 && 'pitch-long')}
      aria-label={`重音：${reading}，${type}型（${accent}）`}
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
      </span>
      <span className="pitch-type" aria-hidden="true">{type}</span>
    </span>
  );
}

/** 單字的重音：有查到（UniDic 和 Wiktionary 一致，或〜ます形照規則推出來）才顯示，沒有就什麼都不畫 */
export function WordPitch({ w, className }: { w: Vocab; className?: string }) {
  const accent = ACCENTS[w[0]];
  if (accent === undefined) return null;
  return <Pitch reading={kana(w[0]).replace(/\*\*/g, '')} accent={accent} className={className} />;
}
