import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import i18n from "../../i18n/config";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

interface ErrorBoundaryProps {
  readonly children: React.ReactNode;
  readonly resetKey?: string;
  readonly fallback?: React.ReactNode;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(err: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: err instanceof Error ? err.message : "Unexpected UI error",
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ hasError: false, message: "" });
    }
  }

  render(): React.ReactElement {
    if (this.state.hasError) {
      return (
        <>
          {this.props.fallback ?? (
            <div className="rounded-xl border border-status-danger/40 bg-status-danger/10 p-6 text-center space-y-3 max-w-lg mx-auto my-10">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-status-danger/15 text-status-danger">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="text-sm font-bold text-text-primary">
                {i18n.t("common.error_boundary_title")}
              </h2>
              <p className="text-xs text-text-secondary wrap-break-word">
                {this.state.message}
              </p>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: "" })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary hover:bg-accent-hover px-3.5 py-2 text-xs font-semibold text-white transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {i18n.t("common.retry")}
              </button>
            </div>
          )}
        </>
      );
    }
    return <>{this.props.children}</>;
  }
}
