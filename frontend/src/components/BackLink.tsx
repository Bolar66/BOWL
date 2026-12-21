import { Link } from 'react-router-dom';
import Icon from './Icon';

// The way back at the top left of a page; the text names the page it leads to
export default function BackLink({ to, children }: { to: string; children: string }) {
  return <Link to={to} className="back-link"><Icon name="back" size={18} />{children}</Link>;
}
