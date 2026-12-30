import dns from "node:dns";
import net from "node:net";

/**
 * Wraps `dns.lookup` so that names are resolved by querying the DNS server
 * directly. The operating system lookup is used when that fails, and always
 * for local names and IPv6-only requests.
 */
export function createDirectLookup(systemLookup, resolve4) {
  return function lookup(hostname, options, callback) {
    const done = (typeof options === "function" ? options : callback);
    const settings = (typeof options === "number" ? { family: options } : typeof options === "object" && options) || {};
    const { family, all } = settings;
    const askSystem = () => systemLookup(hostname, settings, done);

    const isLocalName = !hostname || !hostname.includes(".") || hostname.endsWith(".local") || hostname.endsWith(".localhost");
    if (isLocalName || net.isIP(hostname) || family === 6 || family === "IPv6") return askSystem();

    resolve4(hostname, (error, addresses) => {
      if (error || !addresses?.length) return askSystem();
      if (all) done(null, addresses.map((address) => ({ address, family: 4 })));
      else done(null, addresses[0], 4);
    });
  };
}

const INSTALLED = Symbol.for("interviewx.directDns");

/** Replaces the process-wide lookup used by `fetch` and other outgoing connections. */
export function installDirectDns() {
  const state = globalThis;
  if (state[INSTALLED]) return;
  state[INSTALLED] = true;

  const resolver = new dns.Resolver({ timeout: 1000, tries: 2 });
  dns.lookup = createDirectLookup(dns.lookup, resolver.resolve4.bind(resolver));
}
