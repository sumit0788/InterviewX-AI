import "server-only";

export class ApiTiming {
  started = performance.now();
  spans = [];

  constructor(route) { this.route = route; }

  async measure(name, operation) {
    const started = performance.now();
    try {
      return await operation();
    } finally {
      this.spans.push({ name, durationMs: Math.round(performance.now() - started) });
    }
  }

  finish(response) {
    const totalMs = Math.round(performance.now() - this.started);
    const serverTiming = [...this.spans.map(({ name, durationMs }) => `${name};dur=${durationMs}`), `total;dur=${totalMs}`].join(", ");
    response.headers.set("Server-Timing", serverTiming);
    console.info("[api-timing]", JSON.stringify({ route: this.route, status: response.status, totalMs, spans: this.spans }));
    return response;
  }
}
