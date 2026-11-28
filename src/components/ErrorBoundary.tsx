import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0D12] text-[#F4F5F7] flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-white/10 bg-[#12161F] rounded-xl p-6 space-y-4">
            <h2 className="text-xl font-semibold text-white">Audio Box Recovery</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              A workspace operation encountered an issue. Your offline IndexedDB recordings and cloud backups remain safe.
            </p>
            <pre className="text-xs font-mono text-amber-300 bg-black/40 p-3 rounded-lg overflow-x-auto max-h-40">
              {this.state.message}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
