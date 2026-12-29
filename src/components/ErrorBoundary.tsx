import { Component, type ReactNode } from 'react';
import { isNetworkError } from '../lib/online';

/** Instead of a blank screen: says what went wrong and offers a way out. Logged data is on the phone. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const missing = isNetworkError(error.message) || /module/i.test(error.message);
    const offline = !navigator.onLine;
    return (
      <div className="page">
        <h1 className="page-title">{offline ? 'No internet' : missing ? "This page couldn't load" : 'This page broke'}</h1>
        <p style={{ margin: '12px 0 20px' }}>
          {offline ? "This page wasn't downloaded yet, so it needs a connection once." : missing ? 'The connection may be weak, or LiftLog was just updated.' : 'Reopening LiftLog usually fixes it.'} Everything you logged is safe on this phone.
        </p>
        <button className="btn btn--primary btn--lg btn--block" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  }
}
