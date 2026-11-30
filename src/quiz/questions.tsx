import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { Jp, renderRich } from '../components/Jp';
import { Pitch } from '../components/Pitch';
import { PitchLegend } from '../components/PitchHelp';
import { SpeakButton } from '../components/SpeakButton';
import { cx, rescueFocus, useKey } from '../components/Misc';
import type { Question } from '../data/types';
import { hasKanji, judgeAnswer, kanaDiff, matchDigits, romaToKana, type KanaDiff } from '../lib/kana';
import { PARTICLE } from '../lib/pitch';
import { shuffle } from '../lib/random';
import { kana, plain } from '../lib/ruby';
import { speak, speechSupported, useJapaneseVoices } from '../lib/speech';

type Q<T extends Question['t']> = Extract<Question, { t: T }>;

export interface QuestionProps<T extends Question['t']> {
  q: Q<T>;
  /** 作答後呼叫一次 */
  onAnswer: (ok: boolean) => void;
  /** 下一題按鈕（作答後才會出現） */
  nextButton: ReactNode;
}

const PRAISE = ['正解！', 'すごい！', 'その通り！', 'いいですね！', '完璧！'];

export function Feedback({ ok, explain, answer, detail }: { ok: boolean; explain?: string; answer?: ReactNode; detail?: ReactNode }) {
  const praise = useMemo(() => PRAISE[Math.floor(Math.random() * PRAISE.length)], []);
  return (
    <div className={`fb ${ok ? 'ok' : 'bad'}`} role="status">
      <Icon name={ok ? 'check' : 'x'} />
      <div>
        <b lang={ok ? 'ja' : undefined}>{ok ? praise : '差一點！'}</b>
        {answer && <p>正確答案：{answer}</p>}
        {detail}
        {explain && <Jp as="p" ja={false} text={explain} />}
      </div>
    </div>
  );
}

/* ---------- 選擇題、聽力題 ---------- */
function Options({ options, jp, onPick, picked, render }: {
  options: string[];
  jp: boolean;
  picked: number | null;
  onPick: (k: number) => void;
  /** 選項不是單純的文字時（重音題要畫高低線），自己決定怎麼畫 */
  render?: (k: number) => ReactNode;
}) {
  const order = useMemo(() => shuffle(options.map((_, i) => i)), [options]);
  useKey((e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= order.length) onPick(order[n - 1]);
  }, picked === null);
  return (
    <div className={cx('opts', !jp && 'zh')}>
      {order.map((k, n) => (
        <button
          key={k}
          type="button"
          className={cx('opt', picked !== null && (k === 0 ? 'correct' : k === picked ? 'wrong' : 'dim'))}
          disabled={picked !== null}
          onClick={() => onPick(k)}
        >
          <span className="key" aria-hidden="true">{n + 1}</span>
          {render ? render(k) : jp ? <Jp text={options[k]} /> : <span>{options[k]}</span>}
        </button>
      ))}
    </div>
  );
}

/** 聽力題的大播放鈕，下面一顆慢速再聽：長音、促音用正常速度常常聽不出來 */
function ListenPlay({ playing, onPlay }: { playing: boolean; onPlay: (slow: boolean) => void }) {
  return (
    <div className="listen-play">
      <button type="button" className={cx('big-play', playing && 'speaking')} onClick={() => onPlay(false)} aria-label="播放題目">
        <Icon name="volume" />
      </button>
      <button type="button" className="btn small ghost" onClick={() => onPlay(true)}>慢速再聽</button>
    </div>
  );
}

export function ChoiceQuestion({ q, onAnswer, nextButton }: QuestionProps<'c'>) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = (k: number) => {
    if (picked !== null) return;
    setPicked(k);
    onAnswer(k === 0);
  };
  return (
    <>
      <span className="q-type"><Icon name="list" className="ic-sm" />選擇題</span>
      {q.zh && <p className="q-zh">{q.zh}</p>}
      <Jp as="p" className="q-jp" text={q.q} ja={!q.qz} fill={picked !== null ? renderRich(q.o[0]) : undefined} />
      <Options options={q.o} jp={!q.oz} picked={picked} onPick={pick} />
      {picked !== null && (
        <Feedback ok={picked === 0} explain={q.e} answer={picked !== 0 ? (q.oz ? q.o[0] : <Jp text={q.o[0]} />) : undefined} />
      )}
      <div className="q-actions">{picked !== null && nextButton}</div>
    </>
  );
}

export function ListenQuestion({ q, onAnswer, nextButton }: QuestionProps<'l'>) {
  const [picked, setPicked] = useState<number | null>(null);
  const [reveal, setReveal] = useState(false);
  const [playing, setPlaying] = useState(false);
  const voices = useJapaneseVoices();

  const play = async (slow = false) => {
    setPlaying(true);
    await speak(q.say, false, slow);
    setPlaying(false);
  };
  useEffect(() => {
    const t = window.setTimeout(() => void play(), 350);
    return () => window.clearTimeout(t);
    // 只在題目出現時自動播放一次
  }, [q]);

  const pick = (k: number) => {
    if (picked !== null) return;
    setPicked(k);
    setReveal(true);
    onAnswer(k === 0);
  };

  return (
    <>
      <span className="q-type"><Icon name="headphones" className="ic-sm" />聽力題</span>
      <p className="q-zh">聽聽看，選出正確的意思。</p>
      <ListenPlay playing={playing} onPlay={(slow) => void play(slow)} />
      {reveal ? (
        <Jp as="p" className="listen-reveal" text={q.say} />
      ) : (!speechSupported || voices.length === 0) && (
        <p className="hint center">
          聽不到聲音？
          <button type="button" className="btn small ghost" onClick={() => setReveal(true)}>顯示日文</button>
        </p>
      )}
      <Options options={q.o} jp={false} picked={picked} onPick={pick} />
      {picked !== null && <Feedback ok={picked === 0} explain={q.e} answer={picked !== 0 ? q.o[0] : undefined} />}
      <div className="q-actions">{picked !== null && nextButton}</div>
    </>
  );
}

/* ---------- 聽音辨字 ---------- */
export function SoundQuestion({ q, onAnswer, nextButton }: QuestionProps<'s'>) {
  const [picked, setPicked] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const play = async (slow = false) => {
    setPlaying(true);
    await speak(q.say, false, slow);
    setPlaying(false);
  };
  useEffect(() => {
    const t = window.setTimeout(() => void play(), 350);
    return () => window.clearTimeout(t);
    // 只在題目出現時自動播放一次
  }, [q]);

  const pick = (k: number) => {
    if (picked !== null) return;
    setPicked(k);
    onAnswer(k === 0);
  };

  // 重音題：兩個選項念法一樣，選項畫出高低線，下面寫漢字和意思；念的時候都接「が」
  const pitch = q.pitch;
  const said = (o: string) => (pitch ? `${o}${PARTICLE}` : o);
  const drawPitch = (k: number) => <Pitch reading={kana(q.o[k])} accent={pitch![k]} particle="always" />;
  // 漢字和意思一樣（花＝花）就只寫一次
  const wordOf = (k: number) => (plain(q.o[k]) === q.m[k] ? q.m[k] : `${plain(q.o[k])}（${q.m[k]}）`);

  return (
    <>
      <span className="q-type"><Icon name="headphones" className="ic-sm" />{pitch ? '聽音辨字・重音' : '聽音辨字'}</span>
      <p className="q-zh">
        {pitch ? '兩個念法一樣，只差在高低。你聽到的是哪一個？' : '聽聽看，你聽到的是哪一個？'}
      </p>
      {pitch && <PitchLegend className="snd-legend" />}
      <ListenPlay playing={playing} onPlay={(slow) => void play(slow)} />
      <Options
        options={q.o}
        jp
        picked={picked}
        onPick={pick}
        render={pitch && ((k) => (
          <span className="snd-pitch-opt">
            {drawPitch(k)}
            <span className="snd-pitch-word">{wordOf(k)}</span>
          </span>
        ))}
      />
      {picked !== null && (
        <Feedback
          ok={picked === 0}
          explain={q.e}
          detail={
            // 兩個都能再聽一次，對照差在哪裡
            <ul className="snd-compare" aria-label="兩個念法對照">
              {q.o.map((o, i) => (
                <li key={i}>
                  <SpeakButton text={said(o)} label={`播放「${plain(said(o))}」`} />
                  {pitch ? drawPitch(i) : <span lang="ja" className="snd-kana">{o}</span>}
                  <span className="snd-note">
                    {pitch
                      ? (i === 0 ? `剛剛念的：${wordOf(0)}` : wordOf(i))
                      : (i === 0 ? `剛剛念的・${q.m[0]}` : q.m[1] || '對照用')}
                  </span>
                </li>
              ))}
            </ul>
          }
        />
      )}
      <div className="q-actions">{picked !== null && nextButton}</div>
    </>
  );
}

/* ---------- 句子重組 ---------- */
export function OrderQuestion({ q, onAnswer, nextButton }: QuestionProps<'o'>) {
  const bank = useMemo(() => {
    const idx = q.w.map((_, i) => i);
    let s = shuffle(idx);
    for (let tries = 0; tries < 5 && q.w.length > 1 && s.every((k, i) => k === i); tries++) s = shuffle(idx);
    return s;
  }, [q]);
  const [picked, setPicked] = useState<number[]>([]);
  const [result, setResult] = useState<boolean | null>(null);
  const locked = result !== null;
  const bankRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  // 點了詞塊之後：移到下一個還沒用的詞塊，全部放完就到「檢查答案」；按「重來」也一樣接住焦點
  useEffect(() => {
    if (picked.length === q.w.length) {
      actionsRef.current?.querySelector<HTMLButtonElement>('.btn.primary:not(:disabled)')?.focus({ preventScroll: true });
    } else {
      rescueFocus(bankRef.current, answerRef.current, actionsRef.current);
    }
  }, [picked, q.w.length]);
  // 檢查完「檢查答案」會換成「下一題」：autoFocus 在這裡不可靠，直接把焦點移過去
  useEffect(() => {
    if (result !== null) actionsRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [result]);

  const check = () => {
    const answer = picked.map((k) => q.w[k]).join('');
    const ok = [q.w, ...(q.alt ?? [])].some((a) => a.join('') === answer);
    setResult(ok);
    onAnswer(ok);
    void speak(q.w.join(''));
  };

  return (
    <>
      <span className="q-type"><Icon name="shuffle" className="ic-sm" />句子重組</span>
      <p className="q-zh">{q.zh}</p>
      <div ref={answerRef} className={cx('order-answer', result === true && 'correct', result === false && 'wrong')} aria-label="你排出的句子">
        {picked.map((k) => (
          <button
            key={k}
            type="button"
            className="chip placed"
            disabled={locked}
            onClick={() => setPicked((p) => p.filter((x) => x !== k))}
          >
            <Jp text={q.w[k]} />
          </button>
        ))}
      </div>
      <div ref={bankRef} className="order-bank" aria-label="詞塊">
        {bank.map((k) => (
          <button
            key={k}
            type="button"
            className={cx('chip', picked.includes(k) && 'used')}
            disabled={locked || picked.includes(k)}
            onClick={() => setPicked((p) => [...p, k])}
          >
            <Jp text={q.w[k]} />
          </button>
        ))}
      </div>
      {result !== null && (
        <Feedback ok={result} explain={q.e} answer={!result ? <Jp text={q.w.join(' ')} /> : undefined} />
      )}
      <div ref={actionsRef} className="q-actions">
        {result === null ? (
          <>
            <button type="button" className="btn ghost" onClick={() => setPicked([])} disabled={!picked.length}>
              <Icon name="rotate" />重來
            </button>
            <button type="button" className="btn primary" onClick={check} disabled={picked.length !== q.w.length}>
              檢查答案
            </button>
          </>
        ) : nextButton}
      </div>
    </>
  );
}

/* ---------- 打字題 ---------- */
/** 數字題的輸入提示：依答案的格式（3600、9:30、10/17） */
const numberPlaceholder = (a: string) => (a.includes(':') ? '例：9:30' : a.includes('/') ? '例：10/17' : '輸入數字…');

/** 答錯時跟最接近的答案逐字對照。打的是漢字、或差太多（不是打錯幾個字，是答成別的）就不對照 */
function closestDiff(typed: string, answers: string[]): KanaDiff | null {
  if (hasKanji(typed)) return null;
  let best: KanaDiff | null = null;
  for (const a of answers) {
    const d = kanaDiff(typed, kana(a));
    if (!best || d.distance < best.distance) best = d;
  }
  if (!best || best.distance === 0 || best.distance > Math.max(2, Math.ceil([...best.answer].length / 2))) return null;
  return best;
}

/** 你打的和正確念法上下對齊：打錯的字劃掉，少打的地方留一格底線，正確的那格標出來 */
function KanaDiffView({ d }: { d: KanaDiff }) {
  return (
    <div className="kdiff">
      <div className="kdiff-grid" style={{ gridTemplateColumns: `auto repeat(${d.cols.length}, 1.15em)` }} aria-hidden="true">
        <span className="kdiff-label">你打的</span>
        {d.cols.map((c, i) => (
          <span key={`u${i}`} lang="ja" className={cx('kdiff-cell', !c.same && (c.u ? 'x' : 'gap'))}>{c.u}</span>
        ))}
        <span className="kdiff-label">正確念法</span>
        {d.cols.map((c, i) => (
          <span key={`a${i}`} lang="ja" className={cx('kdiff-cell', !c.same && c.a && 'fix')}>{c.a}</span>
        ))}
      </div>
      <p className="visually-hidden">你打的是 <span lang="ja">{d.user}</span>，正確念法是 <span lang="ja">{d.answer}</span>。</p>
      {d.tags.length > 0 && <p className="kdiff-tags">這題差在{d.tags.join('、')}。</p>}
    </div>
  );
}

export function InputQuestion({ q, onAnswer, nextButton }: QuestionProps<'i'>) {
  const [value, setValue] = useState('');
  const [result, setResult] = useState<boolean | null>(null);
  const [hint, setHint] = useState(false);
  const [empty, setEmpty] = useState(false);
  /** 用漢字作答、字也對了，但這題考念法：請他改打假名。written 是日文的寫法（打了繁體字形時才有） */
  const [retry, setRetry] = useState<{ written?: string } | null>(null);
  const [miss, setMiss] = useState<KanaDiff | null>(null);
  const [playing, setPlaying] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, []);
  // 答完之後輸入框變唯讀，焦點移到「下一題」，再按一次 Enter 就能繼續
  useEffect(() => {
    if (result !== null) actionsRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [result]);

  const play = async (slow = false) => {
    if (!q.say) return;
    setPlaying(true);
    await speak(q.say, false, slow);
    setPlaying(false);
  };
  useEffect(() => {
    if (!q.say) return;
    const t = window.setTimeout(() => void play(), 350);
    return () => window.clearTimeout(t);
    // 只在題目出現時自動播放一次
  }, [q]);

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    setEmpty(false);
    setRetry(null);
    const composing = (e.nativeEvent as InputEvent).isComposing;
    // 游標在最後面時才自動轉換，避免在中間修改時跳動；數字題不轉
    if (!q.num && !composing && el.selectionStart === el.value.length) setValue(romaToKana(el.value));
    else setValue(el.value);
  };

  const check = () => {
    if (result !== null) return;
    if (!value.trim()) { setEmpty(true); inputRef.current?.focus(); return; }
    if (q.num) {
      const ok = matchDigits(value, q.a);
      setResult(ok);
      onAnswer(ok);
      return;
    }
    // 結尾還沒轉完的 n 在這裡轉掉，答錯時輸入框才不會留著「ほn」
    const typed = romaToKana(value, true);
    setValue(typed);
    const { verdict, written } = judgeAnswer(typed, q.a);
    if (verdict === 'kanji') {
      setRetry({ written });
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    const ok = verdict === 'ok';
    if (!ok) setMiss(closestDiff(typed, q.a));
    setResult(ok);
    onAnswer(ok);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (result === null) check();
      else actionsRef.current?.querySelector<HTMLButtonElement>('button')?.click();
    }
  };

  const first = kana(q.a[0]);
  const answers = q.num ? q.a.slice(0, 1) : q.a;

  return (
    <>
      <span className="q-type">
        <Icon name={q.say ? 'headphones' : 'keyboard'} className="ic-sm" />{q.say ? '聽寫題' : '打字題'}
      </span>
      <p className="q-zh">{q.zh}</p>
      {q.say && (
        <ListenPlay playing={playing} onPlay={(slow) => void play(slow)} />
      )}
      <Jp
        as="p"
        className="q-jp"
        text={q.q}
        fill={result !== null ? renderRich(result ? value.trim() : q.a[0]) : undefined}
      />
      <div className="input-wrap">
        <label htmlFor="answer-input">在（　）裡填入答案</label>
        <input
          id="answer-input"
          ref={inputRef}
          className={cx('ja-input', result === true && 'correct', result === false && 'wrong')}
          lang={q.num ? undefined : 'ja'}
          inputMode={q.num && /^\d+$/.test(q.a[0]) ? 'numeric' : undefined}
          value={value}
          onChange={onChange}
          onKeyDown={onKeyDown}
          readOnly={result !== null}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder={q.num ? numberPlaceholder(q.a[0]) : '在這裡輸入…'}
          aria-describedby="answer-help"
          aria-invalid={empty || undefined}
        />
        <p className={cx('input-help', retry && 'attn')} id="answer-help" aria-live="polite">
          {empty
            ? '請先輸入答案喔。'
            : retry
              ? <>意思對了！這題考的是念法，請改用假名再打一次。{retry.written && <>日文寫作「<span lang="ja">{retry.written}</span>」。</>}</>
            : q.num
              ? '用阿拉伯數字回答，半形、全形都可以。'
              : '可以直接打羅馬拼音，會自動轉成平假名（nn → ん、xtu → っ、- → ー），也可以用日文輸入法。'}
        </p>
        {hint && result === null && (
          q.say ? (
            <p className="input-hint">提示：聽到的是「<Jp text={q.say} />」。</p>
          ) : (
            <p className="input-hint">提示：答案是「{first[0]}」開頭，共 {first.length} 個假名。</p>
          )
        )}
      </div>
      {result !== null && (
        <Feedback
          ok={result}
          explain={q.e}
          answer={!result ? answers.map((a, i) => <span key={a}>{i > 0 && '／'}<Jp text={a} /></span>) : undefined}
          detail={!result && miss ? <KanaDiffView d={miss} /> : undefined}
        />
      )}
      <div ref={actionsRef} className="q-actions">
        {result === null ? (
          <>
            <button type="button" className="btn ghost" onClick={() => setHint(true)} disabled={hint}>
              <Icon name="bulb" />提示
            </button>
            <button type="button" className="btn primary" onClick={check}>檢查答案</button>
          </>
        ) : nextButton}
      </div>
    </>
  );
}
