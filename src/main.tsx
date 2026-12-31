import React from "react";
import ReactDOM from "react-dom/client";
import "@/i18n";
import "./index.css";
import App from "./App";

async function start() {
  // UI work in a plain browser: a fake backend stands in for Tauri (dev only).
  if (import.meta.env.DEV && !("__TAURI_INTERNALS__" in window)) {
    const { installMockBackend } = await import("./dev/mockBackend");
    installMockBackend();
  }
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

void start();
