import type { Ref } from 'react';
import { answerText } from './answerText';
import ReportQuestion from './ReportQuestion';
import TopicIcon from './TopicIcon';
import type { AnsweredQuestion } from './types';

// The cue card of the host: the right answer, and a sentence or two about why it is right
export default function AnswerCard({ question, ref }: { question: AnsweredQuestion; ref: Ref<HTMLElement> }) {
  // A list of things is on the big screen, and too long for a card
  const list = question.kind === 'order' || question.kind === 'pick';
  return (
    <aside className="tv-card" ref={ref} aria-label="About the answer">
      <span className="tv-card-topic"><TopicIcon topic={question.topic} size={20} /></span>
      {!list && <b>{answerText(question, question.solution)}</b>}
      <p>{question.fact}</p>
      {question.id && <ReportQuestion key={question.id} id={question.id} />}
    </aside>
  );
}
