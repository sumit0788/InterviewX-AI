"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY as KEY } from "@/lib/theme-script";

const current = () => document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
const apply = (theme) => document.documentElement.setAttribute("data-theme", theme);

function subscribe(onChange) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  // Keep other open tabs in step.
  const onStorage = (event) => { if (event.key === KEY && (event.newValue === "light" || event.newValue === "dark")) apply(event.newValue); };
  window.addEventListener("storage", onStorage);
  return () => { observer.disconnect(); window.removeEventListener("storage", onStorage); };
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, current, () => "light");
  const setTheme = (next) => {
    apply(next);
    try { localStorage.setItem(KEY, next); } catch { /* The choice then lasts until the page is closed. */ }
  };
  return { theme, setTheme };
}
