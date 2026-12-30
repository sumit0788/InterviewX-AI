/**
 * npm run dev: always starts the newest version of the website.
 * It closes this project's old dev server, clears the saved build and starts again. Extra options go to Next.js, such as: npm run dev -- -p 4000
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const output = join(root, ".next", "dev");
const windows = process.platform === "win32";

const commandOf = (pid) => {
  try {
    return windows
      ? execFileSync("powershell.exe", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`], { encoding: "utf8" }).replace(/\s*\r?\n\s*/g, " ")
      : execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
  } catch { return ""; }
};
const running = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; } };

/** Next.js notes its process number here. The number may since belong to another program, so check before closing it. */
async function closeOldServer() {
  const lock = join(output, "lock");
  if (!existsSync(lock)) return;
  let pid;
  try { pid = Number(JSON.parse(readFileSync(lock, "utf8")).pid); } catch { return; }
  if (!Number.isInteger(pid) || pid <= 0 || !running(pid)) return;
  const command = commandOf(pid).toLowerCase();
  if (!command.includes("next") || (windows && !command.includes(join(root, "node_modules").toLowerCase()))) return;
  console.log("Closing the old dev server…");
  if (windows) execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  else process.kill(pid, "SIGTERM");
  for (let tries = 0; tries < 50 && running(pid); tries += 1) await new Promise((done) => setTimeout(done, 100));
}

await closeOldServer();
// A build saved before files were renamed or removed can keep asking for them. Windows may hold files for a moment, hence the retries.
rmSync(output, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });

const server = spawn(process.execPath, [join(root, "node_modules", "next", "dist", "bin", "next"), "dev", ...process.argv.slice(2)], { cwd: root, stdio: "inherit" });
// Ctrl+C reaches Next.js too; wait for it to finish.
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { if (signal === "SIGTERM") server.kill(signal); });
server.on("exit", (code) => process.exit(code ?? 0));
