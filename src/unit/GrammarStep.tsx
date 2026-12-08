import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Icon } from '../components/Icon';
import { Jp, renderRich } from '../components/Jp';
import { CoverToggle, cx, focusLost, rescueFocus, Zh } from '../components/Misc';
import { SpeakButton } from '../components/SpeakButton';
import { toast } from '../components/Toast';
import type { GrammarPoint, GrammarTable } from '../data/types';
import { shuffle } from '../lib/random';
import type { StepProps } from '../pages/UnitPage';
import { addSentenceCards, scheduleNumberCards } from '../state/actions';
import { useAppState } from '../state/store';

/** 每個文法點最後的「小試身手」：選錯會說明原因，可以再選，直到選對 */
function MiniCheck({ c }: { c: NonNullable<GrammarPoint['c']> }) {
  const order = useMemo(() => shuffle(c.o.map((_, i) => i)), [c]);
  const [wrong, setWrong] = useState<number[]>([]);
  const [solved, setSolved] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const last = wrong[wrong.length - 1];

  const choose = (k: number) => {
    if (solved || wrong.includes(k)) return;
    if (k === 0) setSolved(true);
    else setWrong((w) => [...w, k]);
  };

  // 選過的按鈕會變 disabled：焦點移到這題其他選項，答對後停在這題上，Tab 才能接著往下
  useEffect(() => {
    if (!wrong.length && !solved) return;
    if (solved) {
      if (focusLost()) boxRef.current?.focus({ preventScroll: true });
    } else {
      rescueFocus(boxRef.current);
    }
  }, [wrong, solved]);

  // 一頁有好幾題，所以數字鍵只在焦點落在這一題裡面時才作答
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const n = Number(e.key);
    if (n >= 1 && n <= order.length) { e.preventDefault(); choose(order[n - 1]); }
  };

  return (
    <div className="mini" ref={boxRef} tabIndex={-1} onKeyDown={onKeyDown}>
      <p className="mini-label"><Icon name="sparkle" className="ic-sm" />小試身手</p>
      <Jp as="p" className="mini-q" text={c.q} ja={false} fill={solved ? renderRich(c.o[0]) : undefined} />
      <div className="opts">
        {order.map((k, n) => (
          <button
            key={k}
            type="button"
            className={cx('opt', solved && k === 0 && 'correct', wrong.includes(k) && 'wrong', solved && k !== 0 && 'dim')}
            disabled={solved || wrong.includes(k)}
            onClick={() => choose(k)}
          >
            <span className="key" aria-hidden="true">{n + 1}</span>
            <Jp text={c.o[k]} />
          </button>
        ))}
      </div>
      {solved ? (
        <div className="fb ok" role="status">
          <Icon name="check" />
          <div><b>正確！</b>{c.e && <Jp as="p" ja={false} text={c.e} />}</div>
        </div>
      ) : last !== undefined ? (
        <div className="fb bad" role="status">
          <Icon name="x" />
          <div>
            <b>再想想看～</b>
            <Jp as="p" ja={false} text={c.w?.[last - 1] ? `${c.w[last - 1]}再選一次看看。` : '可以再選一次。'} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 說明裡的對照表。手機上 tr 會改成 grid（列標題移到上方），所以每個元素都補上 role：
 * 改了 display 的表格，有些瀏覽器會把表格語意拿掉。
 */
function DescTable({ t }: { t: GrammarTable }) {
  // 手機版每一列是 grid，欄數從這裡帶進 CSS
  const style = { '--cols': t.cols.length } as CSSProperties;
  // 列標題全部留空的表（例如日期 1〜5 號／6〜10 號）就不留列標題那一欄
  const heads = t.rows.some(([head]) => head);
  return (
    <table className="g-table" role="table" style={style}>
      <thead role="rowgroup">
        <tr role="row">
          {heads && <td className="gt-corner" aria-hidden="true" />}
          {t.cols.map((c) => <th key={c} scope="col" role="columnheader"><Jp text={c} ja={false} /></th>)}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {t.rows.map(([head, cells], r) => (
          <tr key={r} role="row">
            {heads && <th scope="row" role="rowheader"><Jp text={head} ja={false} /></th>}
            {cells.map(([jp, zh], c) => (
              <td key={c} role="cell">
                <Jp as="p" className="gt-jp" text={jp} />
                {zh && <Zh className="gt-zh">{zh}</Zh>}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GrammarCard({ g, i, fresh }: { g: GrammarPoint; i: number; fresh: boolean }) {
  return (
    <article className={cx('gpoint', fresh && 'fresh')}>
      <header className="g-head">
        <span className="g-label">文法 {i + 1}</span>
        {fresh && <span className="new-tag">更新</span>}
        <Jp as="h3" text={g.t} ja={false} />
        <p className="g-mean">{g.m}</p>
        {g.jt && <p className="g-jt">日文叫「<Jp text={g.jt} />」</p>}
      </header>
      <div className="g-body">
        <div className="formula">
          <span className="f-label">接續・句型</span>
          <Jp className="f-text" text={g.f} ja={false} />
        </div>
        <div className="g-desc">
          {g.d.map((para, k) => (typeof para === 'string'
            ? <Jp as="p" key={k} text={para} ja={false} />
            : <DescTable key={k} t={para} />))}
          {g.more && (
            <details className="g-more">
              <summary><Jp text={g.more.t} ja={false} /></summary>
              <div className="g-more-body">
                {g.more.d.map((para, k) => <Jp as="p" key={k} text={para} ja={false} />)}
              </div>
            </details>
          )}
        </div>
        <div className="examples">
          <h4><Icon name="pencil" className="ic-sm" />例句</h4>
          <ul className="ex-list">
            {g.ex.map(([jp, zh]) => (
              <li className="ex" key={jp}>
                <SpeakButton text={jp} />
                <div>
                  <Jp as="p" className="ex-jp" text={jp} />
                  <Zh className="ex-zh">{zh}</Zh>
                </div>
              </li>
            ))}
          </ul>
        </div>
        {g.n && (
          <aside className="note">
            <Icon name="alert" />
            <p><b>注意　</b>{renderRich(g.n)}</p>
          </aside>
        )}
        {g.c && <MiniCheck c={g.c} />}
      </div>
    </article>
  );
}

export function GrammarStep({ unit, done, complete, next, fresh }: StepProps) {
  const { settings } = useAppState();
  const finish = () => {
    if (!done) {
      const added = addSentenceCards(unit);
      complete();
      const numbers = scheduleNumberCards();
      const parts = [added && `${added} 張例句卡`, numbers && `${numbers} 張數字卡`].filter(Boolean);
      if (parts.length) toast(`已加入 ${parts.join('、')}，之後會在「複習」出現`);
    }
    next();
  };
  return (
    <>
      <div className="sec-head">
        <h2><span className="sec-no">2</span>文法</h2>
        <CoverToggle />
      </div>
      <p className="hint">先看「接續」公式，再讀說明和例句，最後用「小試身手」確認有沒有懂。</p>
      <div className={settings.hideZh ? 'zh-cover' : ''}>
        {unit.grammar.map((g, i) => <GrammarCard key={g.t} g={g} i={i} fresh={fresh.includes(g.t)} />)}
      </div>
      <div className="step-foot">
        <button type="button" className="btn primary" onClick={finish}>
          {done ? '下一步：會話' : '文法讀完了，加入例句卡'}
          <Icon name="arrowRight" />
        </button>
      </div>
    </>
  );
}
