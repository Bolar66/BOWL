import { useChoice } from '../../hooks/useChoice';
import { HINTS, NAMED } from './words';

function Choice({ name, title, text }: { name: string; title: string; text: string }) {
  const [on, choose] = useChoice(name);
  return (
    <label className="lc-switch">
      <span><b>{title}</b>{text}</span>
      <input type="checkbox" role="switch" checked={on} onChange={e => choose(e.target.checked)} />
    </label>
  );
}
// Only this player sees these, and each player chooses their own
export const HintSwitch = () => <Choice name={HINTS} title="Hints from the bowl" text="Tap the bowl for advice that only you see." />;
export const ChoiceSwitches = () => <div className="he-choices"><HintSwitch /><Choice name={NAMED} title="Name my hand" text="Tells in words what your cards make." /></div>;
