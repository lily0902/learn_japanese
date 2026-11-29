import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { Jp } from '../components/Jp';
import { Hanko } from '../components/Misc';
import { examRange, getUnit, LESSONS, PREP, unitLabel, UNITS } from '../data';
import type { ContentUpdate } from '../data/types';
import { addDays, formatLong, formatMonthDay, today, weekday } from '../lib/date';
import { examMinutes, examTotal } from '../quiz/exam';
import { markUpdateSeen, skipExam } from '../state/actions';
import {
  activeDays, deckLoad, isUnitDone, learnedCount, nextUnit, numberCount, pendingExam,
  sentenceCount, stepsDone, streak, unitsDoneOn, unseenUpdates, wrongIds,
} from '../state/selectors';
import { useAppState } from '../state/store';
import { STEPS } from '../state/types';

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'こんばんは';
  if (h < 11) return 'おはようございます';
  if (h < 18) return 'こんにちは';
  return 'こんばんは';
}

function Task({ n, done, optional, title, sub, action, checkLabel }: {
  n: number | string;
  done?: boolean;
  optional?: boolean;
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  /** 左邊圓圈的報讀文字（預設是已完成／未完成） */
  checkLabel?: string;
}) {
  return (
    <li className={`task ${done ? 'done' : ''} ${optional ? 'optional' : ''}`}>
      <span className="task-check" aria-label={checkLabel ?? (done ? '已完成' : '未完成')}>
        {done ? <Icon name="check" className="ic-sm" /> : n}
      </span>
      <div>
        <p className="task-title">{title}</p>
        {sub && <p className="task-sub">{sub}</p>}
      </div>
      {action}
    </li>
  );
}

function UpdateTask({ u }: { u: ContentUpdate }) {
  const step = STEPS.find((x) => x.key === u.step)!;
  return (
    <Task
      n="新"
      checkLabel="內容更新"
      optional
      title={<>{unitLabel(getUnit(u.unit)!)}・{step.label}：<Jp text={u.text} ja={false} /></>}
      sub={`${formatMonthDay(u.date)}補充`}
      action={
        <div className="task-actions">
          <Link className="btn small" to={`/unit/${u.unit}/${u.step}`} state={{ toFresh: true }}>去看看</Link>
          <button type="button" className="btn small ghost" onClick={() => markUpdateSeen(u.id)}>看過了</button>
        </div>
      }
    />
  );
}

function StampCalendar({ days }: { days: Set<string> }) {
  const t = today();
  const start = addDays(t, -(weekday(t) + 28));
  const cells = Array.from({ length: 35 }, (_, i) => addDays(start, i));
  return (
    <div className="calendar" role="list" aria-label="最近五週的學習紀錄">
      {'日一二三四五六'.split('').map((w) => <span key={w} className="cal-head" aria-hidden="true">{w}</span>)}
      {cells.map((d) => {
        const active = days.has(d);
        const cls = ['cal-day', active && 'active', d === t && 'today', d > t && 'future'].filter(Boolean).join(' ');
        return (
          <span key={d} className={cls} role="listitem" aria-label={`${formatMonthDay(d)}${active ? '，有學習' : ''}`}>
            {Number(d.slice(8))}
          </span>
        );
      })}
    </div>
  );
}

export default function Home() {
  const s = useAppState();
  const nu = nextUnit(s);
  const exam = pendingExam(s);
  // 到期的卡超過每天上限時，今天只排上限內的份量，其他留到之後
  const w = deckLoad(s, 'word');
  const sen = deckLoad(s, 'sentence');
  const num = deckLoad(s, 'number');
  const [due, sDue, nDue] = [w.now, sen.now, num.now];
  const learned = learnedCount(s);
  const sLearned = sentenceCount(s);
  const nLearned = numberCount(s);
  const wrongN = wrongIds(s).length;
  const updates = unseenUpdates(s);
  const doneToday = unitsDoneOn(s, today());
  const doneCount = UNITS.filter((u) => isUnitDone(s, u.id)).length;
  const reviewedToday = !!s.days[today()]?.rev;

  const levels = [
    { lv: '預備', list: PREP },
    { lv: 'N5', list: LESSONS.filter((u) => u.level === 'N5') },
    { lv: 'N4', list: LESSONS.filter((u) => u.level === 'N4') },
  ].map(({ lv, list }) => ({ lv, done: list.filter((u) => isUnitDone(s, u.id)).length, total: list.length }));
  const doneLabel = doneToday.map(unitLabel).join('、');

  // 主要按鈕只給第一個還沒做的任務，其他用一般按鈕，一眼就知道先做哪個
  const pending = [
    !!exam || (doneToday.length === 0 && !!nu),
    learned > 0 && due > 0,
    sLearned > 0 && sDue > 0,
    nLearned > 0 && nDue > 0,
  ];
  const firstTask = pending.indexOf(true) + 1;
  const btn = (n: number) => (n === firstTask ? 'btn primary' : 'btn');
  // 今天有學（月曆會蓋章）而且沒有剩下的任務：在任務清單上當場蓋章，當作今天的結尾
  const allDone = firstTask === 0 && activeDays(s).has(today());

  // 5 課都完成後，先推薦綜合測驗；可以跳過直接學下一課
  const examSub = exam && (
    <>
      {examTotal(exam)} 題・約 {examMinutes(exam)} 分鐘・80% 合格
      <br />
      <button type="button" className="link-btn" onClick={() => skipExam(exam.id)}>
        {nu ? `跳過，直接學${unitLabel(nu)}` : '先跳過'}
      </button>
    </>
  );
  const examAction = exam && (
    <Link className={btn(1)} to={`/exam/${exam.id}`}>開始測驗<Icon name="arrowRight" /></Link>
  );

  // 今天大約要花多久：課（或綜合測驗）＋三種卡片，跟各任務顯示的分鐘數一致
  const minutes = (n: number, sec: number) => (n > 0 ? Math.max(1, Math.ceil((n * sec) / 60)) : 0);
  const [wordMin, senMin, numMin] = [minutes(due, 8), minutes(sDue, 20), minutes(nDue, 8)];
  const lessonMin = exam ? examMinutes(exam) : doneToday.length === 0 && nu ? 30 : 0;
  const reviewMin = wordMin + senMin + numMin;
  const laterNote = (n: number, unit: string) => (n > 0 ? `・另外 ${n} ${unit}留到明天以後` : '');

  let task1: ReactNode;
  if (doneToday.length > 0 && exam) {
    task1 = (
      <Task
        n={1}
        done
        title={`今天完成了${doneLabel}`}
        sub={<>下一步：{examRange(exam)}綜合測驗・{examSub}</>}
        action={examAction}
      />
    );
  } else if (doneToday.length > 0) {
    task1 = (
      <Task
        n={1}
        done
        title={`今天完成了${doneLabel}`}
        sub={nu ? `還想多學一點？下一課是${unitLabel(nu)}。` : '全部課程都完成了！'}
        action={nu && <Link className="btn small" to={`/unit/${nu.id}`}>繼續下一課</Link>}
      />
    );
  } else if (exam) {
    task1 = <Task n={1} title={`${examRange(exam)}綜合測驗`} sub={examSub} action={examAction} />;
  } else if (nu) {
    const steps = stepsDone(s, nu.id);
    task1 = (
      <Task
        n={1}
        title={<>學習{unitLabel(nu)}「<Jp text={nu.title} />」</>}
        sub={`${nu.zh}・已完成 ${steps} / 4 步驟`}
        action={<Link className={btn(1)} to={`/unit/${nu.id}`}>{steps ? '繼續學習' : '開始學習'}<Icon name="arrowRight" /></Link>}
      />
    );
  } else {
    task1 = <Task n={1} done title={`${UNITS.length} 課全部完成了！`} sub="おめでとう！接下來用單字卡和錯題本維持記憶。" />;
  }

  let task2: ReactNode;
  if (learned === 0) {
    task2 = <Task n={2} title="複習單字卡" sub="完成第一課的「單字」步驟後，這裡就會出現要複習的卡片。" />;
  } else if (due > 0) {
    task2 = (
      <Task
        n={2}
        title={`複習 ${due} 張到期的單字卡`}
        sub={`大約 ${wordMin} 分鐘${laterNote(w.later, '張')}`}
        action={<Link className={btn(2)} to="/review/cards">開始複習<Icon name="arrowRight" /></Link>}
      />
    );
  } else {
    task2 = (
      <Task
        n={2}
        done
        title="單字卡複習完成"
        sub={w.later > 0 ? `今天的份完成了，剩下的 ${w.later} 張明天以後再複習。` : reviewedToday ? '今天的份已經複習完了！' : '今天沒有到期的卡片。'}
      />
    );
  }

  // 例句卡：讀完第一課的文法後才出現
  let task3: ReactNode = null;
  if (sLearned > 0 && sDue > 0) {
    task3 = (
      <Task
        n={3}
        title={`說出 ${sDue} 句到期的例句`}
        sub={`看中文說日文・大約 ${senMin} 分鐘${laterNote(sen.later, '句')}`}
        action={<Link className={btn(3)} to="/review/sentences">開始說說看<Icon name="arrowRight" /></Link>}
      />
    );
  } else if (sLearned > 0) {
    task3 = <Task n={3} done title="例句卡複習完成" sub={sen.later > 0 ? `今天的份完成了，剩下的 ${sen.later} 句明天以後再說。` : '今天沒有要說的例句了。'} />;
  }

  // 數字卡：讀完預備課 2 的文法後才出現
  const taskN = task3 ? 4 : 3;
  let task4: ReactNode = null;
  if (nLearned > 0 && nDue > 0) {
    task4 = (
      <Task
        n={taskN}
        title={`說出 ${nDue} 張到期的數字卡`}
        sub={`看數字說念法・大約 ${numMin} 分鐘${laterNote(num.later, '張')}`}
        action={<Link className={btn(4)} to="/review/number-cards">開始說說看<Icon name="arrowRight" /></Link>}
      />
    );
  } else if (nLearned > 0) {
    task4 = <Task n={taskN} done title="數字卡複習完成" sub={num.later > 0 ? `今天的份完成了，剩下的 ${num.later} 張明天以後再複習。` : '今天沒有到期的數字卡。'} />;
  }

  return (
    <div className="stack">
      <section className="hero">
        <p className="eyebrow">{formatLong()}</p>
        <h1 lang="ja" className="jp">{greeting()}</h1>
        <p className="greet">今天也前進一點點吧！一課大約 30 分鐘：單字 → 文法 → 會話 → 練習。</p>
        <div className="stats">
          <div className="stat">
            <b><Icon name="flame" />{streak(s)}</b>
            <span>連續天數</span>
          </div>
          <div className="stat">
            <b>{doneCount}<small className="muted">/{UNITS.length}</small></b>
            <span>完成課數</span>
          </div>
          <div className="stat">
            <b>{learned}</b>
            <span>已學單字</span>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="today-head">
          <div>
            <h2>今日任務</h2>
            {allDone && <p className="today-done">今天的份都完成了，月曆上也蓋好章了。明天見！</p>}
            {!allDone && lessonMin + reviewMin > 0 && (
              <p className="today-est">
                今天大約 {lessonMin + reviewMin} 分鐘
                {lessonMin > 0 && reviewMin > 0 && `：${exam ? '綜合測驗' : '一課'} ${lessonMin} 分鐘＋複習 ${reviewMin} 分鐘`}
              </p>
            )}
          </div>
          {allDone && <Hanko animate label="今天的任務都完成了">学</Hanko>}
        </div>
        <ol className="tasks">
          {task1}
          {task2}
          {task3}
          {task4}
          {wrongN > 0 && (
            <Task
              n="＋"
              optional
              title={`錯題本還有 ${wrongN} 題`}
              sub="選做：把之前答錯的題目再練一次，隔天以後答對就會移除。"
              action={<Link className="btn small" to="/review/wrong">練習錯題</Link>}
            />
          )}
        </ol>
      </section>

      {updates.length > 0 && (
        <section className="card">
          <h2>內容更新</h2>
          <p className="card-sub" style={{ marginBottom: 12 }}>這些是你學完之後才補上的內容，回去看一下就不會漏掉。</p>
          <ul className="tasks">
            {updates.map((u) => <UpdateTask key={u.id} u={u} />)}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>學習印章</h2>
        <p className="card-sub" style={{ marginBottom: 12 }}>完成一課、把到期的單字卡或例句卡複習完，或考完一份綜合測驗，當天就會蓋上印章。</p>
        <StampCalendar days={activeDays(s)} />
      </section>

      <section className="card">
        <h2>進度</h2>
        <div className="level-bars">
          {levels.map(({ lv, done, total }) => (
            <div className="level-row" key={lv}>
              <span className="level-tag">{lv}</span>
              <div className="bar" role="progressbar" aria-label={`${lv} 進度`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
                <span style={{ width: `${(done / total) * 100}%` }} />
              </div>
              <span className="muted">{done} / {total} 課</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
