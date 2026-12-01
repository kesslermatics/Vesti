import { Component } from "react";

/**
 * Fängt JS-Fehler in Kind-Komponenten ab und zeigt statt einem Whitescreen
 * eine lesbare Fehlermeldung. Beim Tab-Wechsel wird der Fehler-State gecleart.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || String(error) };
  }

  componentDidCatch(error, info) {
    console.error("[Vesti] Render-Fehler:", error, info?.componentStack);
  }

  // Wenn der übergebene `resetKey` sich ändert (z.B. beim Tab-Wechsel),
  // Fehler-State zurücksetzen damit der neue Tab frisch rendert.
  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: "" });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center px-5 py-20 text-center">
          <p className="label-caps text-muted">Kleiner Zwischenfall</p>
          <h2 className="mt-2 font-display text-[28px] font-semibold leading-tight text-ink-900">Hier ist etwas schiefgelaufen.</h2>
          <p className="mt-2 max-w-xs text-[13.5px] leading-relaxed text-muted">{this.state.message || "Unbekannter Fehler"}</p>
          <button
            onClick={() => this.setState({ hasError: false, message: "" })}
            className="mt-6 h-11 rounded-full bg-ink-900 px-6 text-[14px] font-medium text-paper"
          >
            Noch einmal versuchen
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
