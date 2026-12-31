import React from "react";
import ReactDOM from "react-dom/client";
import * as Sentry from "@sentry/react";
import App from "./App";
import "./index.css";

Sentry.init({
  dsn:
    import.meta.env.VITE_SENTRY_DSN ||
    "https://31f71da16c7a86ece55b47288bda8e41@o4512697579864064.ingest.us.sentry.io/4512697640353792",
  tracesSampleRate: 0.2,
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Sentry.ErrorBoundary fallback={<p style={{ padding: 24 }}>Something went wrong. Please refresh.</p>}>
      <App />
    </Sentry.ErrorBoundary>
  </React.StrictMode>
);
