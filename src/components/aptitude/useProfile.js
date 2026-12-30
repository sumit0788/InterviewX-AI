"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, messageOf } from "./client";

/** Loads saved progress. Practice still works when nobody is signed in or the load fails. */
export function useProfile() {
  const [state, setState] = useState({ status: "loading", data: null, error: "" });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api("profile", { signal: controller.signal })
      .then((data) => setState({ status: "ready", data, error: "" }))
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setState({ status: cause instanceof ApiError && cause.status === 401 ? "signed-out" : "error", data: null, error: messageOf(cause) });
      });
    return () => controller.abort();
  }, [turn]);
  return { ...state, reload: useCallback(() => setTurn((value) => value + 1), []) };
}
