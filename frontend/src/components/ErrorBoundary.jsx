import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-widest text-rose-600">Application Error</p>
            <h1 className="mt-2 text-xl font-bold text-slate-900">Something went wrong</h1>
            <p className="mt-2 text-sm text-slate-600">
              This page ran into an unexpected error. Your saved records are safe.
            </p>
            {this.state.error?.message ? (
              <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-600">
                <summary className="cursor-pointer font-semibold text-slate-700">Technical details</summary>
                <p className="mt-1 break-words font-mono text-[11px]">{this.state.error.message}</p>
              </details>
            ) : null}
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="lgu-button-primary"
              >
                Reload page
              </button>
              <a href="/" className="lgu-button-secondary">
                Go to home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
