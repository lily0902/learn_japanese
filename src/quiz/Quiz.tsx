import { useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { Hanko } from '../components/Misc';
import { getUnit, unitLabel } from '../data';
import type { QuestionWithId } from '../data/types';
import { recordAnswer } from '../state/actions';
import { ChoiceQuestion, InputQuestion, ListenQuestion, OrderQuestion, SoundQuestion } from './questions';
import { clearQuiz, loadQuiz, resumable, saveQuiz } from './session';

interface QuizProps {
  questions: QuestionWithId[];
  /** 第一輪做完時呼叫（「只練錯的」不會再呼叫） */
  onFinish?: (score: number, total: number, wrongs: QuestionWithId[]) => void;
  /** 每答一題要記錄什麼（預設：答錯進錯題本、答對移出） */
  record?: (q: QuestionWithId, ok: boolean) => void;
  /** 結果頁下方的按鈕 */
  footer?: ReactNode;
  /** 顯示題目出自第幾課（錯題本用） */
  showUnit?: boolean;
  /** 自訂題目右上角的標籤（回傳 null 就不顯示），優先於 showUnit */
  tag?: (q: QuestionWithId) => ReactNode;
  /** 做到一半離開也記得進度：存檔名稱（課的練習用）。題目要跟存檔一樣才會接著做 */
  saveKey?: string;
}

function resultCopy(score: number, total: number) {
  const pct = total ? score / total : 0;
  if (pct === 1) return { stamp: <>満点</>, msg: '全對！太厲害了！' };
  if (pct >= 0.8) return { stamp: <>よく<br />できました</>, msg: '很棒！這課已經掌握得不錯了。' };
  if (pct >= 0.5) return { stamp: <>がんばり<br />ました</>, msg: '不錯喔！把錯的題目再看一次會更穩。' };
  return { stamp: <>もう<br />すこし</>, msg: '沒關係，回去看看文法說明，再挑戰一次吧！' };
}

const recordWrong = (q: QuestionWithId, ok: boolean) => recordAnswer(q.id, ok);

export function Quiz({ questions, onFinish, footer, showUnit, tag, saveKey, record = recordWrong }: QuizProps) {
  const [saved] = useState(() => {
    const v = saveKey ? loadQuiz(saveKey) : null;
    return resumable(v, questions) ? v : null;
  });
  const [round, setRound] = useState({ list: questions, n: 0, retry: false });
  const [idx, setIdx] = useState(saved?.idx ?? 0);
  const [score, setScore] = useState(saved?.score ?? 0);
  const [wrongs, setWrongs] = useState<QuestionWithId[]>(() => questions.filter((q) => saved?.wrong.includes(q.id)));
  /** 這次是接著上次的進度：第一題上面提示一下，可以選擇從頭開始 */
  const [resumed, setResumed] = useState(!!saved);
  const [answered, setAnswered] = useState(false);
  const [finished, setFinished] = useState(false);

  const { list } = round;
  const q = list[idx];

  const start = (next: QuestionWithId[], retry: boolean) => {
    if (saveKey) clearQuiz(saveKey);
    setResumed(false);
    setRound((r) => ({ list: next, n: r.n + 1, retry }));
    setIdx(0); setScore(0); setWrongs([]); setAnswered(false); setFinished(false);
  };

  const onAnswer = (ok: boolean) => {
    setAnswered(true);
    record(q, ok);
    if (ok) setScore((s) => s + 1);
    else setWrongs((w) => [...w, q]);
  };

  const goNext = () => {
    setResumed(false);
    if (idx + 1 < list.length) {
      setIdx(idx + 1);
      setAnswered(false);
      // 「只練錯的」那一輪不存：成績已經算過了
      if (saveKey && !round.retry) {
        saveQuiz(saveKey, { ids: list.map((x) => x.id), idx: idx + 1, score, wrong: wrongs.map((x) => x.id) });
      }
    } else {
      if (saveKey) clearQuiz(saveKey);
      if (!round.retry) onFinish?.(score, list.length, wrongs);
      setFinished(true);
    }
  };

  if (!list.length) {
    return <div className="card empty">目前沒有題目。</div>;
  }

  if (finished) {
    const { stamp, msg } = resultCopy(score, list.length);
    return (
      <div className="card result">
        <Hanko size="big" animate>{stamp}</Hanko>
        <p className="score">{score}<small> / {list.length}</small></p>
        <p>{msg}</p>
        <div className="btn-row">
          {wrongs.length > 0 && (
            <button type="button" className="btn" onClick={() => start(wrongs, true)}>
              只練錯的 {wrongs.length} 題
            </button>
          )}
          <button type="button" className="btn" onClick={() => start(questions, false)}>
            <Icon name="rotate" />再做一次
          </button>
        </div>
        {footer && <div className="btn-row">{footer}</div>}
      </div>
    );
  }

  const nextButton = (
    <button type="button" className="btn primary" onClick={goNext} autoFocus>
      {idx + 1 < list.length ? '下一題' : '看結果'}
      <Icon name="arrowRight" />
    </button>
  );
  const key = `${round.n}-${idx}`;
  const unit = getUnit(q.unitId);
  const label = tag ? tag(q) : showUnit && unit ? unitLabel(unit) : null;
  const common = { onAnswer, nextButton };

  return (
    <div className="quiz">
      {resumed && (
        <p className="quiz-resume">
          接著上次的進度，從第 {idx + 1} 題開始（前面答對 {score} 題）。
          <button type="button" className="link-btn" onClick={() => start(questions, false)}>從頭開始</button>
        </p>
      )}
      <div className="quiz-top">
        <span className="count">第 {idx + 1} / {list.length} 題</span>
        <div className="bar" role="progressbar" aria-label="作答進度" aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={idx + (answered ? 1 : 0)}>
          <span style={{ width: `${((idx + (answered ? 1 : 0)) / list.length) * 100}%` }} />
        </div>
      </div>
      <div className="q-card">
        {label && <span className="q-unit">{label}</span>}
        {q.t === 'c' && <ChoiceQuestion key={key} q={q} {...common} />}
        {q.t === 'l' && <ListenQuestion key={key} q={q} {...common} />}
        {q.t === 'o' && <OrderQuestion key={key} q={q} {...common} />}
        {q.t === 'i' && <InputQuestion key={key} q={q} {...common} />}
        {q.t === 's' && <SoundQuestion key={key} q={q} {...common} />}
      </div>
    </div>
  );
}
