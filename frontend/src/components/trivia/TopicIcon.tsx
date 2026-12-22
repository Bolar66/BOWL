import type { Topic } from '../../../../shared/trivia';
import { TOPIC_INFO } from '../../constants/trivia';

export default function TopicIcon({ topic, size = 20 }: { topic: Topic; size?: number }) {
  return (
    <svg className="topic-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={TOPIC_INFO[topic].path} /></svg>
  );
}
