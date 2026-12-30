export class ApiError extends Error { constructor(message, status) { super(message); this.status = status; } }
export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`/api/coding-practice/${path}`, { signal: options.signal, cache: options.cached ? "default" : "no-store", method: options.method || (options.body === undefined ? "GET" : "POST"), ...(options.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(options.body) }) });
  } catch (cause) { if (options.signal?.aborted) throw cause; throw new ApiError("Could not reach the server. Check your connection and retry.", 0); }
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) throw new ApiError(value?.error || `The request failed (${response.status}). Retry in a moment.`, response.status);
  return value;
}
export const messageOf = (cause) => cause instanceof Error ? cause.message : "Something went wrong. Retry in a moment.";

export const LEVEL_TEXT = { Easy: "text-emerald-700", Medium: "text-amber-700", Hard: "text-rose-700" };
export const LEVEL_HEX = { Easy: "#10b981", Medium: "#f59e0b", Hard: "#f43f5e" };
export const STATUS_LABEL = { accepted: "Accepted", wrong_answer: "Wrong answer", compile_error: "Does not compile", runtime_error: "Runtime error", time_limit: "Too slow", memory_limit: "Too much memory", provider_error: "Not checked" };
export const clock = (seconds) => { const s = Math.max(0, Math.floor(seconds)); const rest = `${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; return s >= 3600 ? `${Math.floor(s / 3600)}:${rest}` : rest; };

export const show = (value) => value === undefined ? "nothing" : JSON.stringify(value).replace(/,(?=[^\s])/g, ", ");
/** Checks a custom value against its parameter type. Returns null when it does not fit. */
export function parseValue(text, type) {
  let value;
  try { value = JSON.parse(text); } catch { return null; }
  const fits = (v, t) => t.endsWith("[]") ? Array.isArray(v) && v.every((x) => fits(x, t.slice(0, -2))) : t === "list" ? fits(v, "int[]") : t === "tree" ? Array.isArray(v) && v.every((x) => x === null || Number.isInteger(x)) : t === "int" ? Number.isInteger(v) : t === "double" ? typeof v === "number" : t === "bool" ? typeof v === "boolean" : typeof v === "string";
  return fits(value, type) ? { value } : null;
}
