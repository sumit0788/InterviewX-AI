export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** Calls an aptitude API and turns every failure into a message a person can act on. */
export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`/api/aptitude/${path}`, {
      signal: options.signal, keepalive: options.keepalive,
      ...(options.body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(options.body) }),
    });
  } catch (cause) {
    if (options.signal?.aborted) throw cause;
    throw new ApiError("Could not reach the server. Check your connection and retry.", 0);
  }
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) throw new ApiError(value?.error || `The request failed (${response.status}). Retry in a moment.`, response.status);
  return value;
}

export const messageOf = (cause) => cause instanceof Error ? cause.message : "Something went wrong. Retry in a moment.";

/** One accent per section, used for bubbles, tabs and progress. */
export const ACCENT = {
  quantitative: { text: "text-blue-700", fill: "bg-blue-600", soft: "bg-blue-50", border: "border-blue-600", hex: "#2563eb" },
  logical: { text: "text-violet-700", fill: "bg-violet-600", soft: "bg-violet-50", border: "border-violet-600", hex: "#7c3aed" },
  verbal: { text: "text-teal-700", fill: "bg-teal-600", soft: "bg-teal-50", border: "border-teal-600", hex: "#0d9488" },
  "verbal-reasoning": { text: "text-orange-700", fill: "bg-orange-600", soft: "bg-orange-50", border: "border-orange-600", hex: "#ea580c" },
};

export const LETTERS = ["A", "B", "C", "D"];
export const LEVEL_STYLE = { easy: "bg-emerald-50 text-emerald-700", medium: "bg-amber-50 text-amber-800", hard: "bg-rose-50 text-rose-700" };
export const clock = (seconds) => {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const rest = `${String(Math.floor(total / 60) % 60).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  return hours ? `${hours}:${rest}` : rest;
};
