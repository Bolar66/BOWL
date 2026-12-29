import { PUCKS, type Marker } from '../../cards/pucks';

const NAMES: Record<Marker, string> = { dealer: 'the dealer', small: 'the small blind', big: 'the big blind' };

// The same marker as on the table
export default function Puck({ role, quiet = false }: { role: Marker; quiet?: boolean }) {
  const { letters, color, ink } = PUCKS[role];
  return <span className="he-puck" style={{ background: color, color: ink }}><span aria-hidden="true">{letters}</span>{!quiet && <span className="sr-only">, {NAMES[role]}</span>}</span>;
}
