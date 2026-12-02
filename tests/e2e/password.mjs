// Заметки с паролем: создание, экран пароля, неверный пароль и заморозка, одноразовая
// заметка с паролем, недоступный Redis. Останавливает и запускает контейнер redis
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

import { BASE, OUT, check, compose, finish, newDevice, sleep } from "./lib.mjs";

function png(width, height) {
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      raw.set([60, 120 + y * 3, 200 - x * 3], y * row + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const PNG = png(48, 32);
const FILES = path.join(OUT, "files");
fs.mkdirSync(FILES, { recursive: true });
fs.writeFileSync(path.join(FILES, "photo.png"), PNG);
fs.writeFileSync(path.join(FILES, "burn-secret.txt"), "секрет для одного прочтения");

// Устройство с вводом пароля: ответ пришёл, когда кнопка снова «Открыть» или идёт отсчёт
async function device(url, width = 900) {
  const d = await newDevice(url, { width, height: 900 });
  d.attach = (name) => d.setFiles("#attach-input", [path.join(FILES, name)]);
  d.unlock = async (password) => {
    await d.type("#unlock-password", password);
    await d.eval(`document.getElementById("unlock-submit").click()`);
    await d.waitFor(`document.getElementById("unlock-submit").textContent.startsWith("Открыть")`, "unlock response");
    await sleep(150);
  };
  return d;
}

const visible = (id) => `!document.getElementById("${id}").hidden`;
const textOf = (id) => `document.getElementById("${id}").textContent.trim()`;
const screenState = `({ editor: ${visible("editor-area")}, burn: ${visible("burn-confirm")}, unlock: ${visible("unlock")} })`;
const PASSWORD = "кот-пароль 42";

// === 1. Создание заметки с паролем и файлом ===
const A = await device(`${BASE}/note`);
await A.type("#text", "Код от домофона: 4521");
await A.attach("photo.png");
await A.waitFor(`[...document.querySelectorAll("#attachment-list .upload-item .file-status")].every((s) => s.textContent.includes("Загружен"))`, "upload done");
check("hint hidden before typing password", !(await A.eval(visible("password-hint"))), "");
await A.type("#note-password", PASSWORD);
check("hint visible after typing password", await A.eval(visible("password-hint")), await A.eval(textOf("password-hint")));
await A.eval(`document.getElementById("toggle-password").click()`);
check("toggle shows password", (await A.eval(`document.getElementById("note-password").type`)) === "text", await A.eval(textOf("toggle-password")));
await A.shot("1-create-with-password");
await A.eval(`document.getElementById("toggle-password").click()`);
check("toggle hides password again", (await A.eval(`document.getElementById("note-password").type`)) === "password", "");
await A.eval(`document.getElementById("save").click()`);
await A.waitFor(`location.pathname.startsWith("/n/")`, "saved");
const slug = await A.eval(`location.pathname.split("/").pop()`);
await sleep(300);
check("info says protected", (await A.eval(textOf("info"))).startsWith("Защищена паролем"), await A.eval(textOf("info")));
check("password field cleared after save", (await A.eval(`document.getElementById("note-password").value`)) === "", "");
check("files hint for protected note", await A.eval(visible("note-files-hint")), await A.eval(textOf("note-files-hint")));
check("no download link before password", (await A.eval(`document.querySelectorAll("#note-files a, #note-files button").length`)) === 0, "");
await A.shot("2-saved");

// === 2. Второе устройство: экран пароля, неверный, короткий, верный ===
const B = await device(`${BASE}/n/${slug}`);
await B.waitFor(visible("unlock"), "unlock screen");
check("unlock screen shown, editor hidden", JSON.stringify(await B.eval(screenState)) === JSON.stringify({ editor: false, burn: false, unlock: true }), await B.eval(screenState));
check("unlock info mentions file", await B.eval(visible("unlock-info")), await B.eval(textOf("unlock-info")));
check("password input focused", await B.eval(`document.activeElement.id === "unlock-password"`), "");
await B.shot("3-unlock-screen");

await B.unlock("неверный пароль");
check("wrong password -> attempts left", (await B.eval(textOf("unlock-error"))) === "Неверный пароль. Осталось 4 попытки", await B.eval(textOf("unlock-error")));
check("wrong password -> field marked invalid", (await B.eval(`document.getElementById("unlock-password").getAttribute("aria-invalid")`)) === "true", "");
await B.shot("4-wrong-password");

await B.type("#unlock-password", "abc");
await B.eval(`document.getElementById("unlock-submit").click()`);
await sleep(200);
check("short password rejected on client", (await B.eval(textOf("unlock-error"))).startsWith("Пароль: от 4"), await B.eval(textOf("unlock-error")));

await B.unlock(PASSWORD);
await B.waitFor(visible("editor-area"), "editor after unlock");
check("text after unlock", (await B.eval(`document.getElementById("text").value`)) === "Код от домофона: 4521", await B.eval(`document.getElementById("text").value`));
check("info after unlock", (await B.eval(textOf("info"))) === "Защищена паролем · Хранится бессрочно", await B.eval(textOf("info")));
await B.waitFor(`(() => { const img = document.querySelector("#note-files .file-preview"); return img && img.complete && img.naturalWidth === 48; })()`, "preview loaded");
check("preview loaded", true, "48x32");
check("share panel shown after unlock", await B.eval(`!document.getElementById("share-panel").hidden`), "");
await B.eval(`document.querySelector("#note-files a.button").click()`);
const downloaded = path.join(B.downloads, "photo.png");
for (let i = 0; i < 50 && !fs.existsSync(downloaded); i++) await sleep(200);
check("downloaded file equals original", fs.existsSync(downloaded) && fs.readFileSync(downloaded).equals(PNG), downloaded);
await B.shot("5-unlocked");

// === 3. Заморозка: 5 неверных паролей на новой заметке ===
const second = await A.eval(`fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "вторая", password: "second-pass" }) }).then((r) => r.json()).then((n) => n.slug)`);
await B.goto(`${BASE}/n/${second}`);
await B.waitFor(visible("unlock"), "unlock screen 2");
check("no file info when note has no files", !(await B.eval(visible("unlock-info"))), "");
const messages = [];
for (let i = 0; i < 5; i++) {
  await B.unlock(`wrong-${i}`);
  messages.push(await B.eval(textOf("unlock-error")));
}
check("countdown of attempts", messages[0].endsWith("4 попытки") && messages[3].endsWith("1 попытка"), messages.slice(0, 4).map((m) => m.split(". ")[1]));
const countdown = /^Открыть через (1:00|0:5\d)$/;
const submitText = () => B.eval(textOf("unlock-submit"));
const firstTick = await submitText();
check("5th wrong -> frozen message", messages[4] === "Слишком много неверных попыток", messages[4]);
check("5th wrong -> timer in button right away", countdown.test(firstTick), firstTick);
check("submit disabled while frozen", await B.eval(`document.getElementById("unlock-submit").disabled`), "");
check("password field disabled while frozen", await B.eval(`document.getElementById("unlock-password").disabled`), "");
check("frozen is not 'wrong password' (no red frame)", !(await B.eval(`document.getElementById("unlock-password").hasAttribute("aria-invalid")`)), "");
await B.shot("6-frozen");
await sleep(2100);
const later = await submitText();
check("countdown ticks", later !== firstTick && countdown.test(later), later);
// После перезагрузки таймера нет — его вернёт ответ 429 на следующую попытку
await B.goto(`${BASE}/n/${second}`);
await B.waitFor(visible("unlock"), "unlock screen 2 again");
check("after reload: no timer yet", !(await B.eval(visible("unlock-error"))), "");
await B.unlock("second-pass");
const frozen = await submitText();
check("after reload: 429 -> timer", countdown.test(frozen) && (await B.eval(textOf("unlock-error"))) === "Слишком много неверных попыток", frozen);
check("after reload: submit disabled", await B.eval(`document.getElementById("unlock-submit").disabled`), "");

// === 4. Одноразовая заметка с паролем и файлом ===
await A.goto(`${BASE}/note`);
check("new note page resets password", (await A.eval(`document.getElementById("note-password").value`)) === "" && !(await A.eval(visible("password-hint"))), "");
await A.type("#text", "Одноразовый секрет");
await A.eval(`document.getElementById("burn").checked = true`);
await A.attach("burn-secret.txt");
await A.waitFor(`[...document.querySelectorAll("#attachment-list .upload-item .file-status")].every((s) => s.textContent.includes("Загружен"))`, "upload done 2");
await A.type("#note-password", "burn-pass");
// Enter в поле пароля сохраняет заметку
await A.eval(`document.getElementById("note-password").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))`);
await A.waitFor(`location.pathname.startsWith("/n/")`, "saved burn");
const burnSlug = await A.eval(`location.pathname.split("/").pop()`);
await sleep(300);
check("burn+password info", (await A.eval(textOf("info"))).startsWith("Защищена паролем · Удалится после прочтения"), await A.eval(textOf("info")));

const C = await device(`${BASE}/n/${burnSlug}`, 375);
await C.waitFor(visible("unlock"), "unlock burn");
check("burn unlock info", (await C.eval(textOf("unlock-info"))).startsWith("Заметку можно открыть только один раз"), await C.eval(textOf("unlock-info")));
await C.shot("7-burn-unlock-mobile");
await C.unlock("not-the-pass");
check("wrong password does not burn", (await (await fetch(`${BASE}/api/notes/${burnSlug}`)).status) === 200, "GET 200");
await C.unlock("burn-pass");
await C.waitFor(visible("editor-area"), "editor after burn unlock");
check("burn text shown", (await C.eval(`document.getElementById("text").value`)) === "Одноразовый секрет", "");
check("burn info", (await C.eval(textOf("info"))).startsWith("Заметка удалена с сервера"), await C.eval(textOf("info")));
check("note gone on server", (await (await fetch(`${BASE}/api/notes/${burnSlug}`)).status) === 404, "GET 404");
await C.eval(`document.querySelector("#note-files button.button").click()`);
await C.waitFor(`document.querySelector("#note-files .file-status").textContent === "Скачано"`, "one-time download");
const burnFile = path.join(C.downloads, "burn-secret.txt");
// «Скачано» страница пишет, отдав файл браузеру, а на диск браузер сохраняет его чуть позже
for (let i = 0; i < 50 && !fs.existsSync(burnFile); i++) await sleep(100);
check("one-time file downloaded", fs.existsSync(burnFile) && fs.readFileSync(burnFile, "utf8") === "секрет для одного прочтения", burnFile);
await C.shot("8-burn-opened-mobile");
await C.goto(`${BASE}/n/${burnSlug}`);
check("reload -> 'not found' screen", (await C.eval(visible("not-found"))) && !(await C.eval(visible("editor-area"))), await C.eval(textOf("not-found-title")));
await C.shot("8b-not-found-mobile");

// === 5. Мобильная ширина: редактор с полем пароля ===
const D = await device(`${BASE}/note`, 375);
await D.type("#note-password", "1234");
check("no horizontal scroll at 375px", await D.eval(`document.documentElement.scrollWidth <= 375`), await D.eval(`document.documentElement.scrollWidth`));
await D.shot("9-editor-mobile");

// === 6. Redis недоступен -> 503 ===
const third = await A.eval(`fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "третья", password: "third-pass" }) }).then((r) => r.json()).then((n) => n.slug)`);
await D.goto(`${BASE}/n/${third}`);
await D.waitFor(visible("unlock"), "unlock screen 3");
compose("stop", "redis");
try {
  await D.unlock("third-pass");
  check("redis down -> 503 message", (await D.eval(textOf("unlock-error"))).startsWith("Проверка пароля временно недоступна"), await D.eval(textOf("unlock-error")));
} finally {
  compose("start", "redis");
}
for (let i = 0; i < 50; i++) {
  try {
    compose("exec", "-T", "redis", "redis-cli", "ping");
    break;
  } catch {
    await sleep(200);
  }
}
await D.unlock("third-pass");
await D.waitFor(visible("editor-area"), "editor after redis back");
check("redis back -> unlock works", (await D.eval(`document.getElementById("text").value`)) === "третья", "");

finish();
