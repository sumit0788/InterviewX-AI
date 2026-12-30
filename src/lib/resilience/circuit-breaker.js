/**
 * Stops calling a service that keeps failing, so that users get the backup or a clear message at once.
 * closed: calls go through. open: calls are skipped. half-open: one trial call decides.
 * The state is per server on purpose: it needs no network call to read.
 */
export class CircuitBreaker {
  failed = 0;
  openUntil = 0;
  trialUntil = 0;
  limit;
  coolDownMs;
  now;

  constructor(options = {}) {
    this.limit = options.failures ?? 3;
    this.coolDownMs = options.coolDownMs ?? 60_000;
    this.now = options.now ?? Date.now;
  }

  get state() {
    if (this.failed < this.limit) return "closed";
    return this.now() < this.openUntil ? "open" : "half-open";
  }

  /** Call this right before the request. In the half-open state only one caller gets a yes. */
  allows() {
    const state = this.state;
    if (state !== "half-open") return state === "closed";
    if (this.now() < this.trialUntil) return false;
    // A trial that never reports back must not block the service for good.
    this.trialUntil = this.now() + this.coolDownMs;
    return true;
  }

  succeeded() { this.failed = 0; this.openUntil = 0; this.trialUntil = 0; }

  hasFailed() {
    this.failed = Math.min(this.limit, this.failed + 1);
    this.trialUntil = 0;
    if (this.failed >= this.limit) this.openUntil = this.now() + this.coolDownMs;
  }
}

// Shared by all route bundles of one server.
const runtime = globalThis;
const circuits = runtime.__interviewXCircuits ??= new Map();

export function circuit(name, options) {
  let found = circuits.get(name);
  if (!found) {
    found = new CircuitBreaker(options);
    // Names can contain a requested model, so the list must not grow without end.
    if (circuits.size < 50) circuits.set(name, found);
  }
  return found;
}
export const circuitStates = () => Object.fromEntries([...circuits].map(([name, item]) => [name, item.state]));

/** An answer such as "bad request" shows that the service works. Timeouts, 429 and 5xx count as failures. */
export const isOutage = (status) => status === undefined || status === 408 || status === 429 || status >= 500;
