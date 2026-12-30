"use client";

import { useCallback, useSyncExternalStore } from "react";

const memory = new Map();
const subscribers = new Map();

function getError(key) {
  if (memory.has(key)) return memory.get(key) || "";
  try { return typeof window === "undefined" ? "" : window.sessionStorage.getItem(key) || ""; }
  catch { return ""; }
}

function subscribe(key, listener) {
  const group = subscribers.get(key) || new Set();
  group.add(listener);
  subscribers.set(key, group);
  return () => { group.delete(listener); if (!group.size) subscribers.delete(key); };
}

export function usePersistentError(key) {
  const error = useSyncExternalStore((listener) => subscribe(key, listener), () => getError(key), () => "");
  const setError = useCallback((next) => {
    memory.set(key, next);
    try {
      if (next) window.sessionStorage.setItem(key, next);
      else window.sessionStorage.removeItem(key);
    } catch { /* The in-memory value still survives renders when browser storage is disabled. */ }
    subscribers.get(key)?.forEach((listener) => listener());
  }, [key]);
  return [error, setError];
}
