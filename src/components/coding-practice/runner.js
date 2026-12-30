import { PY_RUNTIME } from "@/lib/coding-practice/py-runtime";
import { snake } from "@/lib/coding-practice/starters";
export const CASE_LIMIT_MS = 4000;
const LOAD_LIMIT_MS = 60000;
/** Owns one worker for scripts and one for Python. After a time limit a worker is ended and the next run starts a new one. */
export class CodeRunner {
  workers = {};
  next = 0;
  stop = null;

  open(kind) {
    return (this.workers[kind] ??= kind === "python"
      ? new Worker(`${location.origin}/coding/python-worker.mjs`, { type: "module" })
      : new Worker(new URL("./runner.worker.js", import.meta.url), { type: "module" }));
  }
  kill(kind) { this.workers[kind]?.terminate(); delete this.workers[kind]; }
  dispose() { this.stop?.("The run was stopped."); this.kill("script"); this.kill("python"); }

  /** Loads Python early, so that the first run does not have to wait for it. */
  warmPython() { if (!this.workers.python) this.open("python").postMessage({ id: ++this.next, warm: true, runtime: PY_RUNTIME }); }

  run(language, code, spec, cases, onCase) {
    this.stop?.("The run was stopped.");
    const kind = language === "python" ? "python" : "script";
    const worker = this.open(kind), id = ++this.next, outputs = [];
    return new Promise((resolve) => {
      let timer = 0;
      const finish = (outcome) => { clearTimeout(timer); worker.removeEventListener("message", onMessage); worker.removeEventListener("error", onError); this.stop = null; resolve(outcome); };
      const fail = (broken) => { this.kill(kind); finish({ outputs, broken }); };
      const limit = (ms, then) => { clearTimeout(timer); timer = window.setTimeout(then, ms); };
      const tooSlow = () => {
        const output = { timedOut: true, error: `Stopped after ${CASE_LIMIT_MS / 1000} seconds.`, ms: CASE_LIMIT_MS };
        this.kill(kind); onCase?.(outputs.length, output); outputs.push(output); finish({ outputs });
      };
      const onError = () => fail("The code runner stopped. Run again.");
      const onMessage = ({ data }) => {
        if (data.id !== id) return;
        if (data.type === "fatal") finish({ outputs, fatal: data.error });
        else if (data.type === "broken") fail(data.error);
        else if (data.type === "done") finish({ outputs });
        else { if (data.type === "case") { outputs.push(data.output); onCase?.(data.index, data.output); } limit(CASE_LIMIT_MS, tooSlow); }
      };
      this.stop = fail;
      worker.addEventListener("message", onMessage); worker.addEventListener("error", onError);
      if (language === "python") {
        limit(LOAD_LIMIT_MS, () => fail("Python did not finish loading. Run again."));
        worker.postMessage({ id, runtime: PY_RUNTIME, code, names: [snake(spec.name), spec.name], kinds: JSON.stringify(spec.params.map((p) => p.type)), result: spec.result, cases });
      } else {
        // Code at the top level can also loop forever, so scripts get a short limit from the start.
        limit(CASE_LIMIT_MS + 6000, () => fail("The code did not start in time. Look for an endless loop outside your function."));
        worker.postMessage({ id, language, code, spec, cases });
      }
    });
  }
}
