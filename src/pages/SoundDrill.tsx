import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { Quiz } from '../quiz/Quiz';
import { ACCENT_QUESTIONS, drawSounds, SOUND_SIZE } from '../quiz/soundDrill';
import { getState } from '../state/store';

/* 聽音辨字：長音、促音、清濁，每次從學過的單字變出 10 題，其中 3 題是重音題。不進錯題本、不算連續天數 */

const noRecord = () => {};
const draw = () => drawSounds(Object.keys(getState().srs));

export default function SoundDrill() {
  const [round, setRound] = useState(() => ({ n: 0, questions: draw() }));
  const again = () => setRound((r) => ({ n: r.n + 1, questions: draw() }));

  return (
    <>
      <nav className="crumbs" aria-label="路徑">
        <Link to="/review"><Icon name="arrowLeft" className="ic-sm" />複習</Link>
      </nav>
      <h1 className="page-title">聽音辨字</h1>
      <p className="page-sub">
        聽日文，選出聽到的是哪一個。專練中文母語者最容易聽漏的長音、促音和清濁音，題目從你學過的單字變化出來；每輪另外有 {ACCENT_QUESTIONS} 題重音題，念法一樣、只差在高低（雨／飴）。聽不出來就按「慢速再聽」。答錯不會進錯題本。
      </p>
      <Quiz
        key={round.n}
        questions={round.questions}
        record={noRecord}
        footer={
          <button type="button" className="btn primary" onClick={again}>
            再來 {SOUND_SIZE} 題<Icon name="arrowRight" />
          </button>
        }
      />
    </>
  );
}
