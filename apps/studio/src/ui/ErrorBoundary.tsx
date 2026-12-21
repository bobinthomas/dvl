import { Component, type ReactNode } from "react";
import { SESSION_KEY } from "./session-store.js";

/** A render crash shows a way out instead of a white page that survives reloads. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="gate">
        <div className="gate-card">
          <h1>Something broke</h1>
          <p className="muted">{this.state.error.message}</p>
          <button
            className="btn primary"
            onClick={() => {
              try {
                localStorage.removeItem(SESSION_KEY);
              } catch {
                /* storage blocked */
              }
              window.location.reload();
            }}
          >
            Reset session
          </button>
        </div>
      </div>
    );
  }
}
