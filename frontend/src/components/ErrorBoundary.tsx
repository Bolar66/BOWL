import { Component, type ReactNode } from 'react';
import { reportError } from '../monitoring/faults';
import { BowlMark } from './BowlLogo';

interface ErrorBoundaryState {
  hasError: boolean;
}

// An unexpected error in a view shows a clear message instead of an empty white page
export default class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Error in the view:', error);
    reportError(error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="auth-page">
        <div className="card view-error">
          <BowlMark size={84} className="tipped-bowl" />
          <h1>Something went wrong</h1>
          <p className="muted">Reload the page. If you were in a game, you’ll get back to the same room.</p>
          <button className="btn btn-primary btn-block" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </main>
    );
  }
}
