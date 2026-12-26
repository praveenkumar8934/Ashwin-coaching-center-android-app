import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

const oneSignalWebAppId = import.meta.env.VITE_ONESIGNAL_APP_ID;
if (oneSignalWebAppId && typeof window !== "undefined") {
  const w = window as unknown as { OneSignalDeferred?: Array<(os: { init: (cfg: Record<string, unknown>) => Promise<void> }) => void> };
  w.OneSignalDeferred = w.OneSignalDeferred || [];
  w.OneSignalDeferred.push(async (OneSignal) => {
    await OneSignal.init({ appId: oneSignalWebAppId, allowLocalhostAsSecureOrigin: true });
  });
  const s = document.createElement("script");
  s.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
  s.defer = true;
  document.head.appendChild(s);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
