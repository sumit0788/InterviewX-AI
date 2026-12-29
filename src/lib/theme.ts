"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY as KEY } from "@/lib/theme-script";

export type Theme = "light" | "dark";

const current = (): Theme => document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
const apply = (theme: Theme) => document.documentElement.setAttribute("data-theme", theme);

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  // Keep other open tabs in step.
  const onStorage = (event: StorageEvent) => { if (event.key === KEY && (event.newValue === "light" || event.newValue === "dark")) apply(event.newValue); };
  window.addEventListener("storage", onStorage);
  return () => { observer.disconnect(); window.removeEventListener("storage", onStorage); };
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, current, () => "light" as Theme);
  const setTheme = (next: Theme) => {
    apply(next);
    try { localStorage.setItem(KEY, next); } catch { /* The choice then lasts until the page is closed. */ }
  };
  return { theme, setTheme };
}
