import { Fragment, type ReactNode } from 'react';
import { BLANK, tokenize } from '../lib/ruby';

/** 假名（含ー、〜）連成的一段。不含「・」：中文也用它當分隔號 */
const KANA_RUN = /([ぁ-ゟァ-ヺー-ヿ〜]+)/;

/**
 * 把「食[た]べる」「**重點**」「（　）」轉成 React 元素。
 * ja=false（中文夾雜日文）時，標了讀音的漢字和假名會包成 lang="ja"：換日文字體、朗讀和斷行也照日文來。
 * 沒標讀音的漢字當成中文（說明裡的「名詞」「動詞」這些詞）。
 */
export function renderRich(text: string, fill?: ReactNode, ja = true): ReactNode[] {
  const nodes: ReactNode[] = [];
  const frag = (key: string, child: ReactNode) => <span key={key} lang="ja" className="ja-frag">{child}</span>;
  text.split('**').forEach((part, pi) => {
    const inner: ReactNode[] = [];
    part.split(BLANK).forEach((seg, si) => {
      if (si > 0) {
        inner.push(
          <span key={`b${pi}-${si}`} className={fill ? 'blank filled' : 'blank'} aria-label={fill ? undefined : '空格'}>
            {fill ?? '　'}
          </span>,
        );
      }
      tokenize(seg).forEach((t, ti) => {
        const key = `t${pi}-${si}-${ti}`;
        if (t.rt) {
          const ruby = <ruby key={key}>{t.base}<rt>{t.rt}</rt></ruby>;
          inner.push(ja ? ruby : frag(key, ruby));
        } else if (ja) {
          inner.push(<Fragment key={key}>{t.base}</Fragment>);
        } else {
          t.base.split(KANA_RUN).forEach((s, k) => {
            if (s) inner.push(k % 2 ? frag(`${key}-${k}`, s) : <Fragment key={`${key}-${k}`}>{s}</Fragment>);
          });
        }
      });
    });
    if (pi % 2 === 1) nodes.push(<mark key={`m${pi}`}>{inner}</mark>);
    else nodes.push(...inner);
  });
  return nodes;
}

type Tag = 'span' | 'p' | 'div' | 'h1' | 'h2' | 'h3';

interface JpProps {
  text: string;
  /** 填進（　）的內容（例如作答後顯示答案） */
  fill?: ReactNode;
  /** 內容是日文（預設）還是中文夾雜日文 */
  ja?: boolean;
  as?: Tag;
  className?: string;
}

export function Jp({ text, fill, ja = true, as: El = 'span', className }: JpProps) {
  return (
    <El className={className} lang={ja ? 'ja' : undefined}>
      {renderRich(text, fill, ja)}
    </El>
  );
}
