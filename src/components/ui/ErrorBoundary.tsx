import React from 'react';

interface State {
  error: Error | null;
}

/** Shows a way out when a view crashes or its code cannot be downloaded, instead of a blank page. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const notLoaded = /dynamically imported module|importing a module|preload/i.test(error.message);
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div role="alert" className="panel max-w-md p-6 text-center">
          <h1 className="text-base font-semibold text-ink">
            {notLoaded ? 'This tool could not be loaded' : 'Something went wrong'}
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            {notLoaded
              ? 'Check your internet connection, or reload to get the latest version.'
              : 'Your open documents are still here. Try again, or go to another page.'}
          </p>
          {!notLoaded && <p className="mt-2 break-words font-mono text-xs text-ink-muted">{error.message}</p>}
          <div className="mt-4 flex justify-center gap-2">
            {!notLoaded && (
              <button onClick={() => this.setState({ error: null })} className="btn-primary text-xs">Try again</button>
            )}
            <button onClick={() => window.location.reload()} className="btn-secondary text-xs">Reload</button>
          </div>
        </div>
      </div>
    );
  }
}
