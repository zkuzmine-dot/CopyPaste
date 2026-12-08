// Запускает браузерные сценарии: находит Chrome или Edge, поднимает его без окна со своим
// временным профилем и гоняет сценарии по очереди. Приложение должно быть запущено (make up).
//   make test-e2e                 все сценарии
//   make test-e2e s="keys text"   только эти
// E2E_BROWSER — путь к браузеру, E2E_THEME=dark — тёмная тема, E2E_BASE_URL — адрес приложения,
// E2E_OUT — папка для скриншотов и скачанных файлов

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:8000";
const OUT = process.env.E2E_OUT ?? path.join(os.tmpdir(), "copypaste-e2e");
// Пароли идут раньше языка: они перезапускают Redis и сбрасывают счётчик неверных попыток
const SCENARIOS = ["keys", "text", "files", "resume", "password", "i18n", "limits"];

const CANDIDATES = {
  win32: [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    path.join(process.env.LOCALAPPDATA ?? "", "Google/Chrome/Application/chrome.exe"),
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  linux: ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"].flatMap(
    (name) => (process.env.PATH ?? "").split(path.delimiter).map((dir) => path.join(dir, name)),
  ),
};

function findBrowser() {
  if (process.env.E2E_BROWSER) {
    return process.env.E2E_BROWSER;
  }
  return (CANDIDATES[process.platform] ?? CANDIDATES.linux).find((file) => existsSync(file));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Браузер сам выбирает свободный порт и пишет его в профиль
async function devToolsPort(profile) {
  const file = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100; i++) {
    if (existsSync(file)) {
      const port = readFileSync(file, "utf8").split("\n")[0].trim();
      if (port) return port;
    }
    await sleep(150);
  }
  throw new Error("browser did not open a DevTools port");
}

// Edge на Windows перезапускает себя отдельным процессом, и kill() закрывает только запускающий:
// настоящий браузер остался бы жить с открытым профилем. Browser.close закрывает именно его
async function closeBrowser(browser, port) {
  if (port) {
    try {
      const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      const socket = new WebSocket(webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve, { once: true });
        socket.addEventListener("error", reject, { once: true });
      });
      const closed = new Promise((resolve) => socket.addEventListener("close", resolve, { once: true }));
      socket.send(JSON.stringify({ id: 1, method: "Browser.close" }));
      await Promise.race([closed, sleep(5000)]);
    } catch {
      console.warn("The browser did not answer Browser.close");
    }
  }
  browser.kill();
  await new Promise((resolve) => (browser.exitCode === null ? browser.once("exit", resolve) : resolve()));
}

// Пока браузер работает, в профиле лежит его замок (lockfile на Windows, SingletonLock на
// Linux и macOS). Он исчезает, когда браузер дописал профиль и вышел: удалять раньше нельзя
async function profileReleased(profile) {
  const locks = ["lockfile", "SingletonLock"].map((name) => path.join(profile, name));
  for (let i = 0; i < 100 && locks.some((lock) => existsSync(lock)); i++) {
    await sleep(100);
  }
}

function runScenario(name, port) {
  return new Promise((resolve) => {
    const out = path.join(OUT, name);
    rmSync(out, { recursive: true, force: true });
    const child = spawn(process.execPath, [path.join(HERE, `${name}.mjs`)], {
      stdio: "inherit",
      env: { ...process.env, E2E_CDP_PORT: port, E2E_OUT: out, E2E_BASE_URL: BASE },
    });
    child.on("exit", (code) => resolve(code === 0));
  });
}

const selected = process.argv.slice(2);
const unknown = selected.filter((name) => !SCENARIOS.includes(name));
if (unknown.length) {
  console.error(`Unknown scenarios: ${unknown.join(", ")}. Available: ${SCENARIOS.join(", ")}`);
  process.exit(2);
}
const names = selected.length ? SCENARIOS.filter((name) => selected.includes(name)) : SCENARIOS;

try {
  await fetch(BASE);
} catch {
  console.error(`The app does not answer at ${BASE}. Start it with: make up`);
  process.exit(2);
}
const executable = findBrowser();
if (!executable) {
  console.error("Chrome or Edge not found. Set E2E_BROWSER to the browser executable");
  process.exit(2);
}

const profile = mkdtempSync(path.join(os.tmpdir(), "copypaste-e2e-"));
const browser = spawn(
  executable,
  ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "about:blank"],
  { stdio: "ignore" },
);
const summary = [];
let port = null;
try {
  port = await devToolsPort(profile);
  for (const name of names) {
    console.log(`\n=== ${name} ===`);
    const start = Date.now();
    const ok = await runScenario(name, port);
    summary.push({ name, ok, seconds: Math.round((Date.now() - start) / 1000) });
  }
} finally {
  await closeBrowser(browser, port);
  await profileReleased(profile);
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.warn(`Could not remove the temporary browser profile (${error.code}): ${profile}`);
  }
}

console.log("\n=== summary ===");
for (const { name, ok, seconds } of summary) {
  console.log(`${ok ? "OK  " : "FAIL"} ${name.padEnd(10)} ${seconds} s`);
}
console.log(`Screenshots and downloads: ${OUT}`);
process.exit(summary.length === names.length && summary.every((s) => s.ok) ? 0 : 1);
