import type { DailyAnswer, DailyTask } from '../../../../shared/daily';
import { formatNumber } from '../../constants/trivia';
import { VERDICT } from '../../constants/daily';
import { sourceName } from '../trivia/answerText';
import ReportQuestion from '../trivia/ReportQuestion';
import { Ball } from './DailyBowl';

const list = (value: unknown) => (Array.isArray(value) ? value as number[] : [value as number]);

// The player's own answer beside the right one
function Compare({ task, answer }: { task: DailyTask; answer: DailyAnswer }) {
  const { options, stick } = task;
  if (task.kind === 'number') {
    return (
      <dl className="daily-numbers">
        <div><dt>You said</dt><dd>{formatNumber(answer.value as number, stick!)}</dd></div>
        <div className="right"><dt>It is</dt><dd>{formatNumber(answer.solution as number, stick!)}</dd></div>
      </dl>
    );
  }
  if (task.kind === 'order') {
    const mine = list(answer.value);
    return (
      <ol className="daily-order">
        {list(answer.solution).map((option, i) => {
          const place = mine.indexOf(option);
          return (
            <li key={option} className={place === i ? 'right' : ''}>
              <b>{i + 1}</b><span>{options![option]}</span>
              {answer.values && <em>{formatNumber(answer.values.numbers[i]!, answer.values.format)}</em>}
              {place !== i && <small>You put it {['first', 'second', 'third', 'last'][place]}</small>}
            </li>
          );
        })}
      </ol>
    );
  }
  const right = list(answer.solution);
  const mine = list(answer.value);
  return (
    <ul className="daily-options">
      {options!.map((option, i) => {
        const [isRight, isMine] = [right.includes(i), mine.includes(i)];
        return (
          <li key={i} className={isRight ? 'right' : isMine ? 'wrong' : ''}>
            {option}{isMine && <span className="daily-mine">Your answer</span>}
          </li>
        );
      })}
    </ul>
  );
}

// What comes after an answer: how it went, the right answer and why
export default function DailyReveal({ task, answer }: { task: DailyTask; answer: DailyAnswer }) {
  return (
    <div className="daily-reveal">
      <p className="daily-verdict" role="status"><Ball credit={answer.credit} />{VERDICT[answer.credit]}</p>
      <Compare task={task} answer={answer} />
      {answer.fact && <p className="daily-fact">{answer.fact}</p>}
      {(answer.sources.length > 0 || answer.id) && (
        <div className="daily-below">
          {answer.sources.length > 0 && <p>{answer.sources.length > 1 ? 'Sources' : 'Source'}: {answer.sources.map((url, i) => <span key={url}>{i > 0 && ', '}<a href={url} target="_blank" rel="noreferrer">{sourceName(url)}</a></span>)}</p>}
          {answer.id && <ReportQuestion key={answer.id} id={answer.id} />}
        </div>
      )}
    </div>
  );
}
