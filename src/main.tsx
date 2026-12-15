import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./i18n";
import { design } from "./lib/design";
import { isTauri } from "./lib/tauri";

// Set before first paint so the right background is used immediately.
document.documentElement.classList.toggle("tauri", isTauri());

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 2_000, refetchOnWindowFocus: true, retry: 1 } },
});

// Each design brings its own styles, only the chosen one is loaded.
const { default: App } = await (design() === "legacy" ? import("./legacy") : import("./current"));

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
