import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { design } from "./lib/design";
import { restorePrefs } from "./lib/prefs";
import { isTauri } from "./lib/tauri";
import { isMac } from "./lib/platform";

// Set before first paint so the right background is used immediately.
document.documentElement.classList.toggle("tauri", isTauri());
document.documentElement.classList.toggle("mac", isTauri() && isMac);

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 2_000, refetchOnWindowFocus: true, retry: 1 } },
});

await restorePrefs();
// Reads the language from the restored preferences.
await import("./i18n");

// Each design brings its own styles, only the chosen one is loaded.
const { default: App } = await (design() === "legacy" ? import("./legacy") : import("./current"));

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
