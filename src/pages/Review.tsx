import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { Jp } from '../components/Jp';
import { FalseFriend, Hanko, useKey } from '../components/Misc';
import { hasPitch, isKanaWord, WordPitch } from '../components/Pitch';
import { PitchLegend } from '../components/PitchHelp';
import { RecordBar } from '../components/Recorder';
import { SpeakButton } from '../components/SpeakButton';
import { getUnit, NUMBER_CARDS, QUESTIONS, SENTENCES, unitLabel, WORDS } from '../data';
import { ACCENTS } from '../data/accents';
import { meaningFromKanji } from '../lib/kana';
import { shuffle } from '../lib/random';
import { useRecorder } from '../lib/recorder';
import { kana, plain } from '../lib/ruby';
import { speak } from '../lib/speech';
import { intervalLabel, nextInterval, newCard, type Card, type Grade } from '../lib/srs';
import { gradeWord, markReviewDone, restoreCard } from '../state/actions';
import {
  DAILY_CAP, deckLoad, learnedCount, numberContrasts, numberCount, sentenceCount, todayKeys, wrongIds,
} from '../state/selectors';
import { getState, useAppState } from '../state/store';
import { Quiz } from '../quiz/Quiz';
import { SOUND_SIZE } from '../quiz/soundDrill';
import NumberDrill from './NumberDrill';
import SoundDrill from './SoundDrill';

const GRADES: { g: Grade; label: string }[] = [
  { g: 0, label: '忘記了' },
  { g: 1, label: '有點難' },
  { g: 2, label: '記得' },
  { g: 3, label: '太簡單' },
];

function Crumbs() {
  return (
    <nav className="crumbs" aria-label="路徑">
      <Link to="/review"><Icon name="arrowLeft" className="ic-sm" />複習</Link>
    </nav>
  );
}

type Deck = 'word' | 'sentence' | 'number';

/** 記得幾次以上的單字改成看中文想日文：先認得，再說得出來（忘記了就退回看日文） */
export const REVERSE_AFTER = 2;

/**
 * 一張卡的正面與背面；produce = 先開口說再翻面，mode 是這種卡的提示標籤。
 * flippedFront：翻面之後正面換成這個（全假名的字翻面後，高低線直接畫在大字上）。
 * pitch：卡背有沒有畫高低線（有的話，卡片下面放「怎麼看高低線？」）
 */
interface Face {
  produce: boolean; mode?: string; tap?: string; front: ReactNode; flippedFront?: ReactNode; back: ReactNode; say: string; useKana: boolean;
  pitch?: boolean;
}

function faceOf(key: string, card: Card): Face | null {
  const word = WORDS.get(key);
  if (word) {
    const { w, unit } = word;
    const jp = <Jp className="fc-jp" text={w[0]} />;
    const meta = <span className="fc-meta">{w[2] ? `${w[2]}・` : ''}{unitLabel(unit)}</span>;
    // 「≠中文」的提醒只放卡背：放正面會洩漏答案
    const ff = w[3] && <FalseFriend text={w[3]} className="fc-ff" />;
    // 重音放卡背：翻面時跟著念法一起看。全假名的字，線直接畫在大字上，不用再多一列一樣的假名
    const onWord = isKanaWord(w) && hasPitch(w);
    const pitchedJp = <span className="fc-jp" lang="ja"><WordPitch w={w} className="on-word" /></span>;
    const pitch = onWord ? null : <WordPitch w={w} className="fc-acc" />;
    if (card.r >= REVERSE_AFTER) {
      // 看中文說日文：動詞的詞性寫著辭書形「動詞Ⅱ（決める）」，放正面等於給答案。正面只寫「動詞Ⅱ」，辭書形翻面才看
      const hint = w[2]?.replace(/（.*?）/g, '');
      const dict = w[2]?.match(/（(.*?)）/)?.[1];
      const frontMeta = <span className="fc-meta">{hint ? `${hint}・` : ''}{unitLabel(unit)}</span>;
      return {
        produce: true, say: w[0], useKana: true, pitch: hasPitch(w),
        front: <><span className="fc-zh big">{w[1]}</span>{frontMeta}</>,
        back: <>{onWord ? pitchedJp : jp}{pitch}{ff}{dict && <span className="fc-meta" lang="ja">辭書形：{dict}</span>}</>,
      };
    }
    // 看漢字就懂意思的字（電車、学校）：考意思等於送分，改考念法。正面只放漢字、不放振假名，念法放卡背
    if (!w[3] && meaningFromKanji(w[0], w[1])) {
      return {
        produce: true,
        mode: '看漢字說念法',
        tap: '先念出來，再點卡片或按空白鍵翻面',
        say: w[0],
        useKana: true,
        pitch: hasPitch(w),
        front: <span className="fc-jp" lang="ja">{plain(w[0])}</span>,
        back: (
          <>
            {ACCENTS[w[0]] !== undefined
              ? <WordPitch w={w} className="fc-reading" />
              : <span className="fc-reading" lang="ja">{kana(w[0])}</span>}
            <span className="fc-zh">{w[1]}</span>
            {meta}
          </>
        ),
      };
    }
    return {
      produce: false, say: w[0], useKana: true, pitch: hasPitch(w),
      front: jp,
      flippedFront: onWord ? pitchedJp : undefined,
      // 重音列緊接在上面的字下面（標的是那個字），中文意思放在後面
      back: <>{pitch}<span className="fc-zh">{w[1]}</span>{ff}{meta}</>,
    };
  }
  const num = NUMBER_CARDS.get(key);
  if (num) {
    const [reading, ...others] = num.readings;
    const contrasts = numberContrasts(getState(), num);
    return {
      produce: true,
      mode: '看數字說念法',
      say: reading,
      useKana: true,
      front: (
        <>
          <span className="fc-num" lang="ja">{num.show}</span>
          <span className="fc-hint">{num.zh}</span>
        </>
      ),
      back: (
        <>
          <span className="fc-reading" lang="ja">{reading}</span>
          {others.length > 0 && <span className="fc-meta">也念 <span lang="ja">{others.join('、')}</span></span>}
          {contrasts.length > 0 && (
            <span className="fc-vs">
              <span className="fc-vs-title">別搞混</span>
              {contrasts.map((c) => (
                <span className="fc-vs-row" key={c.reading + c.zh}>
                  <span lang="ja">{c.reading}</span>
                  <span>{c.zh}</span>
                </span>
              ))}
            </span>
          )}
          {num.note && <span className="fc-note">{num.note}</span>}
          <span className="fc-meta">{unitLabel(getUnit(num.unitId)!)}</span>
        </>
      ),
    };
  }
  const sen = SENTENCES.get(key);
  if (!sen) return null;
  return {
    produce: true,
    say: sen.jp,
    useKana: false,
    front: (
      <>
        <span className="fc-prompt">{sen.zh}</span>
        {/* 文法標題放卡背：放正面常常等於給答案（預備課的標題就是招呼語本身） */}
        <span className="fc-meta">{unitLabel(sen.unit)}</span>
      </>
    ),
    back: (
      <>
        <Jp className="fc-sentence" text={sen.jp} />
        <span className="fc-meta">文法 <Jp text={sen.g.t} ja={false} /></span>
      </>
    ),
  };
}

const DECK_COPY = {
  word: {
    none: '還沒有學過的單字。先完成一課的「單字」步驟吧！',
    empty: '目前沒有到期的單字卡，明天再來看看！',
    finished: '今天的單字卡複習完成了，記憶又更牢了。',
  },
  sentence: {
    none: '還沒有例句卡。讀完一課的「文法」步驟後，例句就會加入這裡。',
    empty: '目前沒有到期的例句卡，明天再來看看！',
    finished: '今天的例句卡說完了，開口又更順了。',
  },
  number: {
    none: '還沒有數字卡。讀完預備課 2 的「文法」步驟後，特殊念法就會陸續加入這裡。',
    empty: '目前沒有到期的數字卡，明天再來看看！',
    finished: '今天的數字卡說完了，那些特殊念法又更熟了。',
  },
};

const DECK_COUNT = { word: learnedCount, sentence: sentenceCount, number: numberCount };

/** 單字卡、例句卡、數字卡：free=true 是單字的隨機練習（不影響複習排程） */
function Flashcards({ deck, free = false }: { deck: Deck; free?: boolean }) {
  const [queue, setQueue] = useState<string[]>(() => {
    const s = getState();
    if (free) return shuffle(Object.keys(s.srs).filter((k) => WORDS.has(k))).slice(0, 20);
    return shuffle(todayKeys(s, deck));
  });
  const [total] = useState(queue.length);
  const [doneN, setDoneN] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [finished, setFinished] = useState(false);
  /** 評分前的樣子，按錯可以復原（最多記 20 步） */
  const [history, setHistory] = useState<{ key: string; prev?: Card; queue: string[]; doneN: number }[]>([]);

  const key = queue[0];
  const card = key ? (getState().srs[key] ?? newCard()) : newCard();
  const face = key ? faceOf(key, card) : null;
  const copy = DECK_COPY[deck];
  /** 要說出來的卡：先錄下自己說的，翻面後跟範例對照；換下一張就清掉 */
  const rec = useRecorder();
  useEffect(() => { rec.reset(); }, [key]);

  const flip = () => {
    if (flipped || !face) return;
    rec.stop();
    setFlipped(true);
    void speak(face.say, face.useKana);
  };

  const grade = (g: Grade) => {
    if (!flipped || !key) return;
    const prev = getState().srs[key];
    setHistory((h) => [...h.slice(-19), { key, prev, queue, doneN }]);
    if (!free) gradeWord(key, g);
    const rest = queue.slice(1);
    const nextQueue = g === 0 ? [...rest, key] : rest;
    if (g !== 0) setDoneN((n) => n + 1);
    setQueue(nextQueue);
    setFlipped(false);
    if (!nextQueue.length) {
      if (!free) markReviewDone();
      setFinished(true);
    }
  };

  // 按錯評分：卡片回到評分前的排程，回到這張的背面重新評
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    if (!free && last.prev) restoreCard(last.key, last.prev);
    setHistory((h) => h.slice(0, -1));
    setQueue(last.queue);
    setDoneN(last.doneN);
    setFlipped(true);
    setFinished(false);
  };

  useKey((e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); return; }
    if (e.key === 'z' || e.key === 'Backspace') { e.preventDefault(); undo(); return; }
    const n = Number(e.key);
    if (!flipped) return;
    if (free && (n === 1 || n === 2)) grade(n === 1 ? 0 : 2);
    if (!free && n >= 1 && n <= 4) grade((n - 1) as Grade);
  }, !finished);

  if (total === 0) {
    const s = getState();
    const hasAny = DECK_COUNT[deck](s) > 0;
    const later = free ? 0 : deckLoad(s, deck).later;
    return (
      <>
        <Crumbs />
        <div className="card empty">
          <p>{later > 0 ? `今天的份已經複習完了，剩下的 ${later} ${deck === 'sentence' ? '句' : '張'}留到明天。` : hasAny ? copy.empty : copy.none}</p>
          <div className="btn-row center"><Link className="btn primary" to="/">回到今日任務</Link></div>
        </div>
      </>
    );
  }

  if (finished || !face) {
    return (
      <>
        <Crumbs />
        <div className="card result">
          <Hanko size="big" animate>おつかれ<br />さま</Hanko>
          <p className="score">{doneN}<small> 張</small></p>
          <p>{free ? '隨機練習完成！' : copy.finished}</p>
          <div className="btn-row">
            {history.length > 0 && (
              <button type="button" className="btn ghost" onClick={undo}><Icon name="rotate" />復原最後一張</button>
            )}
            <Link className="btn" to="/review">回到複習</Link>
            <Link className="btn primary" to="/">回到今日任務</Link>
          </div>
        </div>
      </>
    );
  }

  const progress = total ? (doneN / (doneN + queue.length)) * 100 : 0;

  return (
    <>
      <Crumbs />
      <div className="fc-wrap">
        <div className="quiz-top">
          <span className="count">{free ? '隨機練習' : `剩下 ${queue.length} 張`}</span>
          <div className="bar" role="progressbar" aria-label="複習進度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
            <span style={{ width: `${progress}%` }} />
          </div>
          {history.length > 0 && (
            <button type="button" className="link-btn fc-undo" onClick={undo} title="快捷鍵：Z">
              <Icon name="rotate" className="ic-sm" />復原上一張
            </button>
          )}
        </div>
        {/* 按鈕的名稱就是卡片的內容（用 aria-label 會蓋掉卡片上的字，報讀器只念得到「卡片背面」）；翻面後背面用 aria-live 念出來 */}
        <button type="button" className={`fc ${flipped ? 'flipped' : ''}`} onClick={flip}>
          <span className="visually-hidden">{flipped ? '卡片背面：' : '卡片正面：'}</span>
          {face.produce && <span className="fc-mode"><Icon name="mic" className="ic-sm" />{face.mode ?? '看中文說日文'}</span>}
          {flipped && face.flippedFront ? face.flippedFront : face.front}
          {flipped ? (
            <span className={face.produce ? 'fc-back answer' : 'fc-back'} aria-live="polite">{face.back}</span>
          ) : (
            <span className="fc-tap">
              {face.tap ?? (face.produce ? '先用日文說出來，再點卡片或按空白鍵翻面' : '想一想意思，再點卡片或按空白鍵翻面')}
            </span>
          )}
        </button>
        {/* 看中文說日文的卡，翻面前先不給聽（會洩漏答案） */}
        {(!face.produce || flipped) && (
          <div className="btn-row center fc-speak">
            <SpeakButton text={face.say} useKana={face.useKana} />
          </div>
        )}
        {face.produce && <RecordBar rec={rec} />}
        {flipped && (
          free ? (
            <div className="grades two">
              <button type="button" className="grade g0" onClick={() => grade(0)}><kbd className="grade-key">1</kbd>不記得</button>
              <button type="button" className="grade g3" onClick={() => grade(2)}><kbd className="grade-key">2</kbd>記得</button>
            </div>
          ) : (
            <div className="grades">
              {GRADES.map(({ g, label }) => (
                <button key={g} type="button" className={`grade g${g}`} onClick={() => grade(g)}>
                  <kbd className="grade-key">{g + 1}</kbd>
                  {label}
                  <small>{intervalLabel(nextInterval(card, g))}</small>
                </button>
              ))}
            </div>
          )
        )}
        {/* 說明卡在單字頁；複習時翻面看到線，也能在這裡打開精簡版 */}
        {flipped && face.pitch && <PitchLegend className="fc-legend" />}
      </div>
    </>
  );
}

function WrongBook() {
  const [questions] = useState(() => shuffle(wrongIds(getState()).map((id) => QUESTIONS.get(id)!)));
  return (
    <>
      <Crumbs />
      <h1 className="page-title">錯題本</h1>
      <p className="page-sub">隔天以後再答對，題目才會從錯題本移除；答錯當天就答對的，明天會再考一次。</p>
      {questions.length ? (
        <Quiz questions={questions} showUnit footer={<Link className="btn primary" to="/review">回到複習</Link>} />
      ) : (
        <div className="card empty">錯題本是空的，太棒了！</div>
      )}
    </>
  );
}

/** 到期的卡超過每天上限時，說明剩下的排到之後 */
function Later({ n, cap, unit }: { n: number; cap: number; unit: string }) {
  if (n <= 0) return null;
  return <p className="card-sub later">另外 {n} {unit}留到明天以後：每天最多 {cap} {unit}，堆起來的會從最早到期的慢慢消化。</p>;
}

function Overview() {
  const s = useAppState();
  const w = deckLoad(s, 'word');
  const sen = deckLoad(s, 'sentence');
  const num = deckLoad(s, 'number');
  const [due, sDue, nDue] = [w.now, sen.now, num.now];
  const learned = learnedCount(s);
  const sLearned = sentenceCount(s);
  const nLearned = numberCount(s);
  const wrongN = wrongIds(s).length;
  // 只有第一個該做的用主要按鈕，照每天的順序：單字卡 → 例句卡 → 數字卡 → 錯題本（數字練習是選做）
  const first = due > 0 ? 'cards' : sDue > 0 ? 'sentences' : nDue > 0 ? 'number-cards' : wrongN > 0 ? 'wrong' : null;
  const btn = (mode: string) => (mode === first ? 'btn primary' : 'btn');
  return (
    <>
      <h1 className="page-title">複習</h1>
      <p className="page-sub">間隔複習會在你快忘記的時候再出題：記得越熟，下次出現的間隔就越長。</p>
      <div className="review-cards">
        <section className="card">
          <h2><Icon name="layers" />單字卡</h2>
          <p className="big-num">{due}<small>張到期</small></p>
          <Later n={w.later} cap={DAILY_CAP.word} unit="張" />
          <p className="card-sub">已學過 {learned} 個單字。看漢字就懂意思的字（像「電車」）會改問怎麼念；記得兩次以上的，會改成看中文想日文。</p>
          {!learned && <p className="card-sub">完成任何一課的「單字」步驟後，單字就會加入這裡。</p>}
          <div className="btn-row">
            {due > 0 && <Link className={btn('cards')} to="/review/cards">開始複習</Link>}
            {learned > 0 && <Link className="btn" to="/review/free">隨機練習 20 張</Link>}
          </div>
        </section>
        <section className="card">
          <h2><Icon name="mic" />例句卡</h2>
          <p className="big-num">{sDue}<small>句到期</small></p>
          <Later n={sen.later} cap={DAILY_CAP.sentence} unit="句" />
          <p className="card-sub">已加入 {sLearned} 句。看中文說出整句日文，同時複習文法和口說。</p>
          {!sLearned && <p className="card-sub">讀完任何一課的「文法」步驟後，每個文法點會挑一句例句加入這裡。</p>}
          <div className="btn-row">
            {sDue > 0 && <Link className={btn('sentences')} to="/review/sentences">開始說說看</Link>}
          </div>
        </section>
        <section className="card">
          <h2><Icon name="target" />數字卡</h2>
          <p className="big-num">{nDue}<small>張到期</small></p>
          <Later n={num.later} cap={DAILY_CAP.number} unit="張" />
          <p className="card-sub">已加入 {nLearned} 張。日期、年齡、量詞的特殊念法，看到數字就說出來，翻面再對照容易搞混的念法。</p>
          {!nLearned && <p className="card-sub">讀完預備課 2 的「文法」步驟後，特殊念法會每天幾張慢慢加入這裡。</p>}
          <div className="btn-row">
            {nDue > 0 && <Link className={btn('number-cards')} to="/review/number-cards">開始說說看</Link>}
          </div>
        </section>
        <section className="card">
          <h2><Icon name="pencil" />錯題本</h2>
          <p className="big-num">{wrongN}<small>題</small></p>
          <p className="card-sub">練習時答錯的題目會收集在這裡，隔天以後答對就會移除。</p>
          <div className="btn-row">
            {wrongN > 0 && <Link className={btn('wrong')} to="/review/wrong">開始練習</Link>}
          </div>
        </section>
        <section className="card">
          <h2><Icon name="headphones" />數字練習</h2>
          <p className="drill-preview" lang="ja" aria-hidden="true">
            {['1,280円', '9:30', '10月17日', '8階'].map((x) => <span key={x}>{x}</span>)}
          </p>
          <p className="card-sub">價錢、時間、日期、年齡與樓層，每次隨機出 10 題。聽日文寫數字，或看數字打念法。</p>
          <div className="btn-row">
            {/* 沒有到期的卡片時，數字練習就是這頁唯一能做的事 */}
            <Link className={first ? 'btn' : 'btn primary'} to="/review/numbers">開始練習</Link>
          </div>
        </section>
        <section className="card">
          <h2><Icon name="volume" />聽音辨字</h2>
          <p className="drill-preview" lang="ja" aria-hidden="true">
            {['きて／きって', 'おばさん／おばあさん', '雨／飴'].map((x) => <span key={x}>{x}</span>)}
          </p>
          <p className="card-sub">長音、促音、清濁音和重音：中文母語者最容易聽漏的地方。聽日文選出聽到的是哪一個，每次 {SOUND_SIZE} 題。</p>
          <div className="btn-row">
            <Link className="btn" to="/review/sounds">開始練習</Link>
          </div>
        </section>
      </div>
    </>
  );
}

export default function Review() {
  const { mode } = useParams();
  if (mode === 'cards') return <Flashcards key="cards" deck="word" />;
  if (mode === 'free') return <Flashcards key="free" deck="word" free />;
  if (mode === 'sentences') return <Flashcards key="sentences" deck="sentence" />;
  if (mode === 'number-cards') return <Flashcards key="number-cards" deck="number" />;
  if (mode === 'wrong') return <WrongBook />;
  if (mode === 'numbers') return <NumberDrill />;
  if (mode === 'sounds') return <SoundDrill />;
  return <Overview />;
}
