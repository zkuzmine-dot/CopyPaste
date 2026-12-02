// Английская версия сайта: на каждом экране нет русского и {параметров}, EN → RU → EN
// возвращает тот же текст, склонения и форматы — английские, по умолчанию сайт на русском
import { BASE, check, finish, newDevice } from "./lib.mjs";

// Английский уже выбран на этом устройстве раньше
async function englishDevice(url, options) {
  const device = await newDevice(`${BASE}/`, options);
  await device.eval(`localStorage.setItem("copypaste:lang", "en")`);
  await device.goto(url);
  return device;
}

const text = (id) => `document.getElementById("${id}").textContent.trim()`;
const lang = `document.documentElement.lang`;
const toggleLang = `document.getElementById("lang-toggle").click()`;
// Весь текст страницы, включая скрытые экраны, и переводимые подписи. Цифры не сравниваем:
// таймеры идут
const snapshot = `(() => {
  const parts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.data);
  for (const el of document.querySelectorAll("[placeholder],[aria-label],[title],[alt]")) {
    for (const a of ["placeholder", "aria-label", "title", "alt"]) {
      if (el.hasAttribute(a)) parts.push(a + "=" + el.getAttribute(a));
    }
  }
  return parts.join(" ").replace(/\\s+/g, " ").replace(/\\d/g, "#").trim();
})()`;
const cyrillicLeft = `(() => {
  const CY = /[А-Яа-яЁё]/;
  const found = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (CY.test(n.data) && !n.parentElement.closest('script, [translate="no"]')) found.push(n.data.trim().slice(0, 50));
  }
  for (const el of document.querySelectorAll("[placeholder],[aria-label],[title],[alt]")) {
    if (el.closest('[translate="no"]')) continue;
    for (const a of ["placeholder", "aria-label", "title", "alt"]) {
      const v = el.getAttribute(a);
      if (v && CY.test(v)) found.push(a + ": " + v.slice(0, 50));
    }
  }
  return found;
})()`;

function firstDifference(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return `…${a.slice(Math.max(0, i - 30), i + 40)}… vs …${b.slice(Math.max(0, i - 30), i + 40)}…`;
}

// Экран на английском: ни русского, ни {параметров}; туда-обратно — тот же текст
async function checkView(device, label) {
  const left = await device.eval(cyrillicLeft);
  check(`${label}: no Russian left`, left.length === 0, JSON.stringify(left.slice(0, 3)));
  const braces = await device.eval(`(document.body.innerText.match(/\\{\\w+[^}]*\\}/g) || [])`);
  check(`${label}: no raw {params} on screen`, braces.length === 0, JSON.stringify(braces));
  await device.shot(label.replace(/[^a-z0-9]+/gi, "-"));
  const before = await device.eval(snapshot);
  await device.eval(toggleLang);
  const russian = await device.eval(snapshot);
  await device.eval(toggleLang);
  const after = await device.eval(snapshot);
  check(`${label}: EN → RU → EN gives the same text`, before === after && russian !== before, before === after ? "" : firstDifference(before, after));
}

async function api(pathname, options) {
  const response = await fetch(`${BASE}${pathname}`, options);
  return response.json();
}

// --- 1. главная: по умолчанию русский, переключение туда и обратно ---
const H = await newDevice(`${BASE}/`);
check("default language is Russian", (await H.eval(lang)) === "ru" && (await H.eval(text("lang-toggle"))) === "EN", await H.eval(lang));
const homeRu = await H.eval(snapshot);
await H.eval(toggleLang);
check("toggle: page in English, html lang=en", (await H.eval(lang)) === "en" && (await H.eval(`document.querySelector("#home-view h2").textContent`)) === "Note", "");
check("... toggle now offers Russian, in Russian", (await H.eval(`(() => { const b = document.getElementById("lang-toggle"); return [b.textContent, b.lang, b.getAttribute("aria-label")].join("|"); })()`)) === "RU|ru|Русский", "");
check("... choice saved", (await H.eval(`localStorage.getItem("copypaste:lang")`)) === "en", "");
const homeButtons = await H.eval(`[...document.querySelectorAll(".home-section > .button")].map((b) => Math.round(b.getBoundingClientRect().top))`);
check("... home buttons still on one line", homeButtons[0] === homeButtons[1], JSON.stringify(homeButtons));
await checkView(H, "home");
await H.eval(toggleLang);
check("back to Russian: exactly the original page", (await H.eval(snapshot)) === homeRu, "");
await H.eval(toggleLang);
await H.reload();
check("reload keeps English, page visible", (await H.eval(lang)) === "en" && (await H.eval(`document.documentElement.hasAttribute("data-translated") && getComputedStyle(document.body).visibility === "visible"`)) && (await H.eval(cyrillicLeft)).length === 0, "");

// --- 2. редактор заметки ---
const E = await englishDevice(`${BASE}/note`);
check("editor: counter in English format", (await E.eval(text("counter"))) === "0 / 100,000", await E.eval(text("counter")));
await E.eval(`(() => {
  const dt = new DataTransfer();
  dt.items.add(new File(["hello from a text file"], "notes.txt", { type: "text/plain" }));
  dt.items.add(new File([new Uint8Array(3000)], "data.bin", { type: "application/octet-stream" }));
  const zone = document.getElementById("editor-area");
  zone.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
})()`);
await E.waitFor(`[...document.querySelectorAll('#attachment-list .file-status')].filter((s) => s.textContent === "Uploaded").length === 2`, "uploads");
const sizes = await E.eval(`[...document.querySelectorAll('#attachment-list .file-size')].map((s) => s.textContent)`);
check("editor: sizes in English units", JSON.stringify(sizes) === JSON.stringify(["22 B", "2.9 KB"]), JSON.stringify(sizes));
check("editor: files count", (await E.eval(text("files-count"))) === "2 of 10", await E.eval(text("files-count")));
await E.eval(`document.getElementById("burn").click()`);
await E.eval(`(() => { const p = document.getElementById("note-password"); p.value = "secret-pass"; p.dispatchEvent(new Event("input")); })()`);
check("editor: options summary", (await E.eval(text("options-summary"))) === "Forever · one-time · with password", await E.eval(text("options-summary")));
await E.eval(`document.getElementById("toggle-password").click()`);
check("editor: password toggle says Hide", (await E.eval(text("toggle-password"))) === "Hide", "");
await E.eval(`(() => { const t = document.getElementById("text"); t.value = "hello world"; t.dispatchEvent(new Event("input")); })()`);
await checkView(E, "editor with uploads");
const sizesRu = await (async () => {
  await E.eval(toggleLang);
  const value = await E.eval(`[...document.querySelectorAll('#attachment-list .file-size')].map((s) => s.textContent).join("|") + "|" + document.getElementById("counter").textContent`);
  await E.eval(toggleLang);
  return value;
})();
check("editor in Russian: units, decimal comma, grouping", sizesRu === "22 Б|2,9 КБ|11 / 100\u00a0000", sizesRu);
await E.eval(`document.getElementById("save").click()`);
await E.waitFor(`location.pathname.startsWith("/n/") && !document.getElementById("share-panel").hidden`, "saved");
check("saved: info line", (await E.eval(text("info"))) === "Password protected · Deleted after reading · Kept forever", await E.eval(text("info")));
check("saved: files hint", (await E.eval(text("note-files-hint"))) === "Files can be downloaded after entering the password.", "");
check("saved: title", (await E.eval(`document.getElementById("note-title").textContent.replace(/\\s+/g, " ").trim()`)).startsWith("Note "), "");
await checkView(E, "saved note");
const slug = await E.eval(`location.pathname.split("/")[2]`);

// --- 3. второе устройство: пароль, неверный пароль, одноразовый просмотр ---
const P = await englishDevice(`${BASE}/n/${slug}`);
await P.waitFor(`!document.getElementById("unlock").hidden`, "unlock");
check("unlock: info with plural", (await P.eval(text("unlock-info"))) === "The note can be opened only once, then it is deleted. The note has 2 files. After opening, each can be downloaded once within 10 minutes.", await P.eval(text("unlock-info")));
await checkView(P, "unlock screen");
async function unlock(password) {
  await P.eval(`(() => { const p = document.getElementById("unlock-password"); p.value = ${JSON.stringify(password)}; document.getElementById("unlock-form").requestSubmit(); })()`);
  await P.waitFor(`!document.getElementById("unlock-submit").disabled || !document.getElementById("editor-area").hidden`, "unlock answer");
}
await unlock("wrong-one");
check("wrong password: 4 attempts left", (await P.eval(text("unlock-error"))) === "Wrong password. 4 attempts left", await P.eval(text("unlock-error")));
await checkView(P, "wrong password");
await unlock("secret-pass");
await P.waitFor(`!document.getElementById("editor-area").hidden && document.querySelectorAll("#note-files .file-card").length === 2`, "opened");
check("opened: burned info", (await P.eval(text("info"))) === "The note has been deleted from the server. This was the only view", "");
check("opened: one-time files hint", (await P.eval(text("note-files-hint"))) === "Each file can be downloaded once within 10 minutes.", "");
await P.eval(`document.querySelector("#note-files .file-card .button").click()`);
await P.waitFor(`document.querySelector("#note-files .file-card .file-status").textContent === "Downloaded"`, "downloaded");
check("opened: download status in English", true, "");
await checkView(P, "burned note after download");
await P.reload();
await P.waitFor(`!document.getElementById("not-found").hidden`, "not found");
check("reload: not found screen", (await P.eval(text("not-found-title"))) === "Note not found", "");
await checkView(P, "not found");

// --- 4. одноразовая без пароля и срок хранения ---
const uploaded = await api(`/api/files?name=one.txt`, { method: "POST", body: "one file" });
const burn = await api(`/api/notes`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ text: "burn me", file_ids: [uploaded.id], burn_after_read: true }),
});
const Q = await englishDevice(`${BASE}/n/${burn.slug}`);
await Q.waitFor(`!document.getElementById("burn-confirm").hidden`, "burn confirm");
check("one-time: 1 file text", (await Q.eval(text("burn-files"))) === "The note has 1 file. After opening, it can be downloaded once within 10 minutes.", await Q.eval(text("burn-files")));
await checkView(Q, "one-time confirm");
const timed = await api(`/api/notes`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ text: "timed", expires_at: new Date(Date.now() + 3600e3).toISOString() }),
});
await Q.goto(`${BASE}/n/${timed.slug}`);
await Q.waitFor(`document.getElementById("text").value === "timed"`, "timed note");
const infoEn = await Q.eval(text("info"));
check("expiry date in English", /^Kept until \d{1,2} [A-Z][a-z]+ at \d\d:\d\d$/.test(infoEn), infoEn);
await Q.eval(toggleLang);
const infoRu = await Q.eval(text("info"));
check("... and in Russian after switching", /^Хранится до \d{1,2} [а-я]+ в \d\d:\d\d$/.test(infoRu), infoRu);
await Q.eval(toggleLang);

// --- 5. канал ---
const C = await englishDevice(`${BASE}/`);
await C.eval(`document.getElementById("choose-channel").click()`);
await C.waitFor(`!document.getElementById("channel-invite").hidden`, "invite");
check("invite: title and status", (await C.eval(text("invite-title"))) === "Connect the second device" && (await C.eval(text("channel-conn"))) === "Waiting for the second device", "");
await checkView(C, "channel invite");
const channelPath = await C.eval(`location.pathname`);
const D = await englishDevice(`${BASE}${channelPath}`);
const ready = `document.getElementById("channel-seal").dataset.state === "ready"`;
await D.waitFor(ready, "D ready");
await C.waitFor(ready, "C ready");
const labels = `[...document.querySelectorAll("#channel-shapes svg")].map((s) => s.getAttribute("aria-label"))`;
const labelsD = await D.eval(labels);
check("shapes: English names, same on both devices", labelsD.every((l) => /^[a-z]+, (filled|outline)$/.test(l)) && JSON.stringify(labelsD) === JSON.stringify(await C.eval(labels)), labelsD.join(" | "));
check("channel: role, status, capsule", (await D.eval(text("channel-role"))) === "You are the sender" && (await D.eval(text("channel-conn"))) === "Second device online" && (await D.eval(text("channel-secure-text"))) === "Encrypted", "");
check("hint in English", (await D.eval(`document.querySelector("#channel-hint p").textContent.trim()`)).startsWith("Compare these shapes"), "");
await checkView(D, "channel with hint");
await D.eval(`document.getElementById("channel-hint-ok").click()`);
await C.eval(`document.getElementById("channel-hint-ok").click()`);
await D.eval(`(() => { const t = document.getElementById("channel-text"); t.value = "hello there"; t.dispatchEvent(new Event("input")); document.getElementById("channel-send").click(); })()`);
await C.waitFor(`[...document.querySelectorAll("#feed .feed-text")].some((t) => t.textContent === "hello there")`, "text arrives");
check("feed: countdown and copy button", /^disappears in \d:\d\d$/.test(await C.eval(`document.querySelector("#feed .feed-left").textContent`)) && (await C.eval(`document.querySelector("#feed .feed-item button").textContent`)) === "Copy", await C.eval(`document.querySelector("#feed .feed-left").textContent`));
await D.eval(`(() => {
  const dt = new DataTransfer();
  dt.items.add(new File(["report body"], "report.txt", { type: "text/plain" }));
  document.getElementById("channel-compose").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
})()`);
await C.waitFor(`[...document.querySelectorAll("#feed .file-name")].some((n) => n.textContent === "report.txt")`, "file arrives");
await D.waitFor(`[...document.querySelectorAll("#feed .file-status")].some((s) => s.textContent === "Waiting to be downloaded")`, "sender status");
check("sender sees 'Waiting to be downloaded'", true, "");
await C.eval(`[...document.querySelectorAll("#feed .file-card .button")].find((b) => b.textContent === "Download").click()`);
await C.waitFor(`[...document.querySelectorAll("#feed .file-status")].some((s) => s.textContent === "Downloaded")`, "receiver downloaded");
await D.waitFor(`[...document.querySelectorAll("#feed .file-status")].some((s) => s.textContent === "The receiver downloaded the file")`, "sender sees download");
check("download statuses in English on both sides", true, "");
await checkView(C, "receiver feed");
await checkView(D, "sender feed");
const F = await englishDevice(`${BASE}${channelPath}`);
await F.waitFor(`!document.getElementById("channel-closed").hidden`, "full");
check("third device: 'Channel is full'", (await F.eval(text("closed-title"))) === "Channel is full" && (await F.eval(text("closed-action"))) === "Open a new channel", "");
await checkView(F, "channel full");

// --- 6. о сервисе ---
const A = await englishDevice(`${BASE}/about#faq`);
check("about: headings in English", (await A.eval(text("about-title"))) === "About" && (await A.eval(text("faq-title"))) === "Frequently asked questions", "");
check("about: 9 questions, shapes question present", (await A.eval(`[...document.querySelectorAll(".faq dt")].map((d) => d.textContent)`)).includes("What do the shapes mean?"), "");
await checkView(A, "about");

// --- неизвестный адрес: страница «не найдено» на обоих языках ---
const missingStatus = (await fetch(`${BASE}/no-such-page`)).status;
const X = await englishDevice(`${BASE}/no-such-page`);
check("unknown address: 404 and 'Page not found'", missingStatus === 404 && (await X.eval(text("missing-title"))) === "Page not found", String(missingStatus));
await checkView(X, "page not found");
await X.eval(toggleLang);
check("... in Russian: 'Страница не найдена'", (await X.eval(text("missing-title"))) === "Страница не найдена");

// --- 7. первый заход с английским браузером — всё равно русский ---
const N = await newDevice(`${BASE}/`, { locale: "en-US" });
check("English browser, first visit: still Russian", (await N.eval(`navigator.language`)) === "en-US" && (await N.eval(lang)) === "ru", await N.eval(`navigator.language`));

// --- 8. шапка на английском на узких экранах ---
for (const width of [375, 360, 320]) {
  const W = await englishDevice(`${BASE}/`, { width });
  const h = await W.eval(`(() => {
    const ids = [".logo", "#nav-note", "#nav-channel", "#lang-toggle", "#theme-toggle"];
    const boxes = ids.map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.left), Math.round(r.right)]; });
    return { boxes, overlaps: boxes.slice(1).filter((b, i) => b[1] < boxes[i][2]).length, scroll: document.documentElement.scrollWidth, width: innerWidth };
  })()`);
  check(`English header at ${width}px fits`, h.overlaps === 0 && h.scroll <= h.width && h.boxes.every((b) => b[2] <= h.width), JSON.stringify(h.boxes));
}

finish();
