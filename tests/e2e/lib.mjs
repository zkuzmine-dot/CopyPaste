// Общее для браузерных сценариев: браузер через Chrome DevTools Protocol, «устройства»
// (отдельные профили со своим localStorage и IndexedDB), проверки и доступ к Docker.
// Браузер запускает run.mjs и передаёт порт в E2E_CDP_PORT

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Корень проекта: оттуда идут команды docker compose
export const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:8000";
// Скриншоты и около 100 МБ скачанных файлов — вне проекта: он в OneDrive и смонтирован в контейнер
export const OUT =
  process.env.E2E_OUT ?? path.join(os.tmpdir(), "copypaste-e2e", path.basename(process.argv[1], ".mjs"));
const THEME = process.env.E2E_THEME ?? "light";
const PORT = process.env.E2E_CDP_PORT ?? "9222";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

mkdirSync(OUT, { recursive: true });

let connection = null;
// Браузер сообщает о каждом нарушении Content Security Policy — копим их со всех устройств
const cspViolations = [];

async function connect() {
  const version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const socket = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  let nextId = 1;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method === "Log.entryAdded" && /Content Security Policy/i.test(msg.params.entry.text)) {
      cspViolations.push(msg.params.entry.text.slice(0, 200));
    }
  });
  const send = (method, params = {}, sessionId) => {
    const id = nextId++;
    socket.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  };
  return { socket, send, userAgent: version["User-Agent"] };
}

let deviceCount = 0;

// script — выполняется до кода страницы при каждой загрузке (подмена fetch/WebSocket);
// locale — язык браузера, как у пользователя из другой страны
export async function newDevice(url, { width = 1100, height = 820, script = null, locale = null } = {}) {
  connection ??= await connect();
  const { send } = connection;
  const downloads = path.join(OUT, `downloads-${++deviceCount}`);
  mkdirSync(downloads, { recursive: true });
  const { browserContextId } = await send("Target.createBrowserContext");
  await send("Browser.setDownloadBehavior", { behavior: "allow", browserContextId, downloadPath: downloads });
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId);
  await send("Page.enable", {}, sessionId);
  await send("Network.enable", {}, sessionId);
  await send("Log.enable", {}, sessionId);
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 500 }, sessionId);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: THEME }] }, sessionId);
  if (locale) {
    await send("Emulation.setLocaleOverride", { locale }, sessionId);
    await send("Emulation.setUserAgentOverride", { userAgent: connection.userAgent, acceptLanguage: locale }, sessionId);
  }
  const device = {
    downloads,
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails));
      }
      return r.result.value;
    },
    async waitFor(expression, label, timeout = 15000) {
      const start = Date.now();
      for (;;) {
        const value = await device.eval(expression);
        if (value) return value;
        if (Date.now() - start > timeout) throw new Error(`timeout: ${label}`);
        await sleep(150);
      }
    },
    inject(source) {
      return send("Page.addScriptToEvaluateOnNewDocument", { source }, sessionId);
    },
    async goto(target) {
      await send("Page.navigate", { url: target }, sessionId);
      await sleep(1000);
    },
    async reload() {
      await send("Page.reload", {}, sessionId);
      await sleep(1000);
    },
    network(conditions) {
      return send(
        "Network.emulateNetworkConditions",
        { offline: false, latency: 0, uploadThroughput: -1, downloadThroughput: -1, ...conditions },
        sessionId,
      );
    },
    async setFiles(selector, files) {
      const { result } = await send("Runtime.evaluate", { expression: `document.querySelector(${JSON.stringify(selector)})` }, sessionId);
      await send("DOM.setFileInputFiles", { objectId: result.objectId, files }, sessionId);
    },
    type(selector, value) {
      return device.eval(`(() => {
        const input = document.querySelector(${JSON.stringify(selector)});
        input.value = ${JSON.stringify(value)};
        input.dispatchEvent(new Event("input", { bubbles: true }));
      })()`);
    },
    async shot(name) {
      const { data } = await send("Page.captureScreenshot", { captureBeyondViewport: true }, sessionId);
      writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, "base64"));
    },
  };
  if (script) await device.inject(script);
  await device.goto(url);
  return device;
}

// Ключи обменялись, капсула с фигурами готова. Не зависит от языка интерфейса
export const channelReady = `document.getElementById("channel-seal").dataset.state === "ready"`;

export async function createChannel(device) {
  await device.eval(`document.getElementById("choose-channel").click()`);
  await device.waitFor(`/^\\/c\\/[a-z0-9]{8}$/.test(location.pathname) && !document.getElementById("channel-invite").hidden`, "channel created");
  return device.eval(`location.pathname.slice(3)`);
}

// Создатель (получатель) и подключившийся (отправитель) с обменявшимися ключами
export async function pairChannel({ creator = {}, joiner = {} } = {}) {
  const A = await newDevice(`${BASE}/`, creator);
  const slug = await createChannel(A);
  const B = await newDevice(`${BASE}/c/${slug}`, joiner);
  await A.waitFor(channelReady, "creator ready");
  await B.waitFor(channelReady, "joiner ready");
  return { A, B, slug };
}

// Браузер пишет скачанный файл на диск чуть позже, чем страница говорит «Скачано»
export async function downloaded(device, name, size, timeout = 30000) {
  const file = path.join(device.downloads, name);
  const start = Date.now();
  while (!(existsSync(file) && statSync(file).size === size)) {
    if (Date.now() - start > timeout) throw new Error(`timeout: ${name} not saved`);
    await sleep(200);
  }
  await sleep(300);
  return readFileSync(file);
}

export function compose(...args) {
  return execFileSync("docker", ["compose", ...args], { cwd: PROJECT, encoding: "utf-8" }).trim();
}

export function sql(query) {
  return compose("exec", "-T", "db", "sh", "-c", `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA -c "$0"`, query);
}

const results = [];

export function check(name, ok, detail = "") {
  results.push(ok);
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "OK  " : "FAIL"} ${name.padEnd(62)} ${text}`);
}

export function finish() {
  check("no Content Security Policy violations in the browser", cspViolations.length === 0, cspViolations.slice(0, 3));
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
  connection?.socket.close();
  process.exit(results.length > 0 && results.every(Boolean) ? 0 : 1);
}
