import React from "react";
import ReactDOM from "react-dom/client";
import "./i18n/config";
import "./styles/tokens.css";
import { App } from "./App";

const viewportMeta = document.querySelector<HTMLMetaElement>(
  'meta[name="viewport"]',
);
const ua = navigator.userAgent;
const isSafariWebKitOnly =
  /AppleWebKit/i.test(ua) &&
  !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS/i.test(ua);
if (viewportMeta && !isSafariWebKitOnly) {
  const currentContent = viewportMeta.getAttribute("content") ?? "";
  if (!currentContent.includes("interactive-widget")) {
    viewportMeta.setAttribute(
      "content",
      `${currentContent}, interactive-widget=resizes-content`,
    );
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
