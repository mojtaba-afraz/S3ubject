import { Component, type ErrorInfo, type ReactNode } from "react";
import i18n from "@/i18n";
import { copyText } from "@/lib/system";
import { Button } from "@/components/ui/button";

interface State {
  error: Error | null;
}

/**
 * Keeps one broken screen or dialog from blanking the whole window: shows
 * what happened, lets the user copy it, and offers a way back.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; onReset?: () => void }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const t = i18n.t.bind(i18n);
    const details = `${error.name}: ${error.message}\n${error.stack ?? ""}`;
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <h1 className="text-base font-semibold">{t("errors.crashTitle")}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">{t("errors.crashBody")}</p>
        <div className="mt-2 flex gap-2">
          <Button
            onClick={() => {
              this.props.onReset?.();
              this.setState({ error: null });
            }}
          >
            {t("common.retry")}
          </Button>
          <Button variant="outline" onClick={() => void copyText(details, i18n.t("common.copied"))}>
            {t("common.copyDetails")}
          </Button>
        </div>
      </div>
    );
  }
}
