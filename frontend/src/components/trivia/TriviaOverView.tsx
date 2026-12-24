import { useState } from 'react';
import BowlArt from '../BowlArt';
import Icon from '../Icon';
import Modal from '../Modal';
import ResultList from '../ResultList';
import { TOPIC_INFO } from '../../constants/trivia';
import { COMPACT, useMedia } from '../../hooks/useMedia';
import { answerText, sourceName } from './answerText';
import ReportQuestion from './ReportQuestion';
import { triviaResult } from './triviaResult';
import TopicIcon from './TopicIcon';
import type { AnsweredQuestion, TriviaOver, TriviaPlayer } from './types';

// Ten Bowls: what the player opened
function foundText({ solution }: AnsweredQuestion, mine: AnsweredQuestion['results'][number] | undefined): string {
  const right = ((mine?.value ?? []) as number[]).filter(i => (solution as number[]).includes(i)).length;
  const wrong = ((mine?.value ?? []) as number[]).length > right;
  return `You found ${right}${wrong ? ' and then opened a wrong one' : ''} (+${mine?.points ?? 0})`;
}

// The end of the game: the result, and the questions with their answers, facts and sources
export default function TriviaOverView({ over, players, myUserId, isHost, hostName, onReplay, onSettings, onExit }: {
  over: TriviaOver; players: TriviaPlayer[]; myUserId?: number; isHost: boolean; hostName: string; onReplay: () => void; onSettings: () => void; onExit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const compact = useMedia(COMPACT);
  const { title, winners, alone } = triviaResult(over, myUserId);
  const me = over.standings.find(s => s.userId === myUserId);
  const ten = over.game === 'ten';
  const left = (userId: number) => userId !== myUserId && !players.some(p => p.userId === userId && p.connected);

  const questions = (
    <ul className="trivia-summary">
      {over.summary.map(q => {
        const mine = q.results.find(r => r.userId === myUserId);
        const knew = q.results.filter(r => r.correct).length;
        return (
          <li key={q.index}>
            <span className={`trivia-mark ${mine?.correct ? 'right' : mine?.points ? 'partly' : ''}`}><TopicIcon topic={q.topic} size={20} /></span>
            <div>
              <p className="trivia-asked">{q.text}{q.kind === 'clues' && q.clues && <span> {q.clues.join(' ')}</span>}</p>
              <p className="trivia-answer">{answerText(q, q.solution)}</p>
              {ten ? <p className="muted">{foundText(q, mine)}</p> : <p className="muted">
                {mine?.correct ? 'You knew it' : mine?.value === null || !mine ? 'You didn’t answer' : `You answered: ${answerText(q, mine.value)}`}
                {mine ? ` (+${mine.points + mine.pot})` : ''}{!alone && `. ${knew}/${q.results.length} knew it.`}
              </p>}
              {q.fact && <p className="trivia-fact">{q.fact}</p>}
              <p className="trivia-sources">{q.sources.length > 1 ? 'Sources' : 'Source'}: {q.sources.map((url, i) => <span key={url}>{i > 0 && ', '}<a href={url} target="_blank" rel="noreferrer">{sourceName(url)}</a></span>)}</p>
              {q.id && <ReportQuestion id={q.id} />}
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flag-over">
      <section className="flag-over-head">
        <BowlArt pieces="trivia" drop heroes={winners} />
        <h1>{title}</h1>
        {me && <p className="muted">{ten ? `${me.correct} right ${me.correct === 1 ? 'answer' : 'answers'} found` : `${me.correct}/${over.count} right`}{me.bestTopic && `, best topic: ${TOPIC_INFO[me.bestTopic].name}`}</p>}
        {alone && over.newRecord && <span className="record-badge"><Icon name="trophy" />New record</span>}
        {alone && !over.newRecord && over.previousBest !== null && <p className="muted">Your record is {over.previousBest.toLocaleString('en-GB')}</p>}
      </section>

      {!alone && (
        <ResultList myUserId={myUserId} rows={over.standings.map(s => ({ player: s, place: s.placement, score: s.score, detail: `${s.correct} right`, left: left(s.userId) }))} />
      )}

      <div className="flag-over-actions">
        {isHost ? <button className="btn btn-primary btn-block btn-lg" onClick={onReplay}>Play again</button> : (
          <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to start a new game</p>
        )}
        <div className="over-tools">
          {isHost && <button className="btn btn-ghost" onClick={onSettings}>Settings</button>}
          <button className="btn btn-ghost" onClick={onExit}>Leave</button>
        </div>
      </div>

      {compact ? (
        <button className="setup-open" onClick={() => setOpen(true)}>
          <span className="disclosure-text"><b>Questions of this game</b><span>Answers, facts and sources</span></span>
          <Icon name="next" />
        </button>
      ) : (
        <div className="flag-over-more">
          <button className="disclosure" onClick={() => setOpen(o => !o)} aria-expanded={open}>
            <span className="disclosure-text"><b>Questions of this game</b><span>Answers, facts and sources</span></span>
            <Icon name="down" />
          </button>
          {open && questions}
        </div>
      )}
      <Modal open={open && compact} label="Questions of this game" onBackdrop={() => setOpen(false)}>
        <h2 className="sheet-title">Questions of this game</h2>
        {questions}
        <button className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>Close</button>
      </Modal>
    </div>
  );
}
