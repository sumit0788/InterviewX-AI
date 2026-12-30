/** Lets plain Node load the app's server modules: resolves "@/", missing extensions and "server-only". */
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const src = new URL("../../src/", import.meta.url);
const fakes = new Map([["@/lib/supabase/admin", new URL("./fake-supabase.mjs", import.meta.url).href]]);
const isFile = (url) => { const path = fileURLToPath(url); return existsSync(path) && statSync(path).isFile(); };

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    if (/^next\/[a-z]+$/.test(specifier)) return next(`${specifier}.js`, context);
    if (fakes.has(specifier)) return next(fakes.get(specifier), context);
    const base = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : specifier.startsWith(".") && context.parentURL?.startsWith(src.href) ? new URL(specifier, context.parentURL) : null;
    if (!base) return next(specifier, context);
    const found = [base.href, `${base.href}.js`, `${base.href}/index.js`].find((href) => isFile(new URL(href)));
    return next(found || specifier, context);
  },
});
