/** Runs JavaScript and TypeScript off the page's main thread, so an endless loop can be stopped by ending the worker. */
import { prepareScript } from "@/lib/coding-practice/js-execute";
const post = (reply) => self.postMessage(reply);

self.onmessage = ({ data }) => {
  const { id, code, language, spec, cases } = data;
  let runCase;
  try { runCase = prepareScript(code, language, spec); }
  catch (error) { post({ id, type: "fatal", error: error.message }); return; }
  post({ id, type: "ready" });
  cases.forEach((args, index) => post({ id, type: "case", index, output: runCase(args) }));
  post({ id, type: "done" });
};
