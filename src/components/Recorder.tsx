import { recordSupported, type Recorder } from '../lib/recorder';
import { Icon } from './Icon';
import { SpeakButton } from './SpeakButton';

/**
 * 「自己說」的錄音鈕：說之前先按錄音，看完答案再跟範例對照著聽。
 * model：範例句（給了才會在錄好之後顯示「聽範例」，跟自己的錄音放在一起）
 */
export function RecordBar({ rec, model }: { rec: Recorder; model?: string }) {
  if (!recordSupported) return null;
  if (rec.state === 'denied') {
    return <p className="hint rec-note">沒辦法使用麥克風：可以在網址列左邊的網站設定裡允許麥克風，再重新整理。</p>;
  }
  return (
    <div className="rec-bar">
      {rec.state === 'idle' && (
        <button type="button" className="btn small" onClick={() => void rec.start()}>
          <Icon name="mic" />錄下我說的
        </button>
      )}
      {rec.state === 'recording' && (
        <button type="button" className="btn small rec-on" onClick={rec.stop}>
          <span className="rec-dot" aria-hidden="true" />說完了，停止錄音
        </button>
      )}
      {rec.state === 'ready' && (
        <>
          <button type="button" className="btn small" onClick={rec.play}>
            <Icon name="play" />聽我說的
          </button>
          {model && (
            <span className="rec-model">
              <SpeakButton text={model} label="聽範例" />範例
            </span>
          )}
          <button type="button" className="link-btn" onClick={() => { rec.reset(); void rec.start(); }}>重錄</button>
        </>
      )}
    </div>
  );
}
