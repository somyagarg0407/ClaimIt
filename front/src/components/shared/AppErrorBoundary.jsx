import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

/**
 * Top-level route ErrorBoundary so unexpected render exceptions or stale lazy
 * chunk load failures present a recoverable UI instead of a blank screen.
 */
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error("[AppErrorBoundary]", error, info?.componentStack || "");
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false });
  };

  handleReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <Section className="pt-10 pb-20 lg:pt-14 lg:pb-28">
          <Container>
            <div className="mx-auto flex max-w-lg flex-col items-center gap-6 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
                <AlertTriangle className="h-9 w-9" strokeWidth={1.75} />
              </div>

              <div className="flex flex-col items-center gap-4">
                <Badge variant="outline">Something Went Wrong</Badge>
                <h1 className="text-balance text-display-sm font-bold text-ink sm:text-display-md">
                  Unable to load this page
                </h1>
                <p className="text-lg leading-relaxed text-gray-500 dark:text-[#B5B5B5]">
                  An unexpected interface error occurred. You can retry or reload the page.
                </p>
              </div>

              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                <Button onClick={this.handleReload} size="lg" className="w-full sm:w-auto">
                  <RefreshCw className="h-4 w-4" />
                  Reload Page
                </Button>
                <Button
                  onClick={this.handleRetry}
                  variant="secondary"
                  size="lg"
                  className="w-full sm:w-auto"
                >
                  Try Again
                </Button>
              </div>
            </div>
          </Container>
        </Section>
      );
    }

    return this.props.children;
  }
}

export { AppErrorBoundary };
export default AppErrorBoundary;
