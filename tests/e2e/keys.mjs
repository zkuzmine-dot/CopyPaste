// Обмен ключами канала: фигуры, подсказка, подмена ключей посередине, «Ключи не сошлись»
import { createHash } from "node:crypto";

import { BASE, check, createChannel, finish, newDevice, sleep } from "./lib.mjs";

const secureText = `document.getElementById("channel-secure-text").textContent`;
const isReady = `${secureText} === "Зашифровано"`;
const shapes = `[...document.querySelectorAll("#channel-shapes svg")].map((s) => s.getAttribute("aria-label"))`;
const hintOpen = `!document.getElementById("channel-hint").hidden && document.getElementById("channel-seal").getAttribute("aria-expanded") === "true"`;
const sealBox = `(() => { const r = document.getElementById("channel-seal").getBoundingClientRect(); return { top: Math.round(r.top), center: Math.round(r.left + r.width / 2), half: Math.round(innerWidth / 2) }; })()`;
const closedTitle = `(document.getElementById("channel-closed").hidden ? "" : document.getElementById("closed-title").textContent)`;

async function rawKey() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
}
const b64 = (bytes) => Buffer.from(bytes).toString("base64url");
const commit = (bytes) => createHash("sha256").update(bytes).digest("base64url");

// Подмена сетевого слоя страницы до загрузки приложения: так видит мир устройство, когда
// ключи подменяет сервер. rewriteIn/rewriteOut получают разобранное событие
function wsPatch({ joinCommitment = null, rewriteOut = "", rewriteIn = "" }) {
  return `(() => {
    const joinCommitment = ${JSON.stringify(joinCommitment)};
    if (joinCommitment) {
      const originalFetch = window.fetch;
      window.fetch = (input, init) => {
        if (typeof input === "string" && input.endsWith("/join")) {
          init = { ...init, body: JSON.stringify({ key_commitment: joinCommitment }) };
        }
        return originalFetch(input, init);
      };
    }
    const Original = window.WebSocket;
    window.WebSocket = class extends Original {
      send(data) {
        let msg = JSON.parse(data);
        ${rewriteOut}
        if (msg !== null) super.send(JSON.stringify(msg));
      }
      addEventListener(type, listener, options) {
        if (type !== "message") return super.addEventListener(type, listener, options);
        return super.addEventListener(type, (event) => {
          let msg = JSON.parse(event.data);
          ${rewriteIn}
          listener(new MessageEvent("message", { data: JSON.stringify(msg) }));
        }, options);
      }
    };
  })();`;
}

// --- 1. обычный обмен ---
const A = await newDevice(`${BASE}/`);
const slug = await createChannel(A);
check("alone: no encryption badge while inviting", await A.eval(`document.getElementById("channel-secure").hidden`));
const B = await newDevice(`${BASE}/c/${slug}`);
await A.waitFor(isReady, "A ready");
await B.waitFor(isReady, "B ready");
check("both devices: 'Зашифровано'", true);
const shapesA = await A.eval(shapes);
const shapesB = await B.eval(shapes);
check("same four shapes on both devices", shapesA.length === 4 && JSON.stringify(shapesA) === JSON.stringify(shapesB), shapesA.join(" | "));
check("shapes have spoken labels", shapesA.every((l) => /^[а-я ]+, (залит|контурн)/.test(l)));
check("capsule: ready, clickable, 4 shapes inside", await B.eval(`(() => { const b = document.getElementById("channel-seal"); return b.dataset.state === "ready" && !b.disabled && b.querySelectorAll(".seal-shape svg").length === 4; })()`));
const boxB = await B.eval(sealBox);
check("capsule: centered at the top of the channel", Math.abs(boxB.center - boxB.half) <= 1 && boxB.top < 120, boxB);
check("first time: hint pops up by itself on both devices", (await A.eval(hintOpen)) && (await B.eval(hintOpen)));
check("hint does not take focus", await B.eval(`document.activeElement === document.body || document.activeElement === null`), await B.eval(`document.activeElement?.id || document.activeElement?.tagName`));
await A.shot("1-creator-verify");
await B.shot("2-joiner-verify");
await B.eval(`document.getElementById("channel-hint-ok").click()`);
check("'Понятно' closes the hint and remembers it", !(await B.eval(hintOpen)) && (await B.eval(`localStorage.getItem("copypaste:shapes-hint-seen") === "1"`)));
await A.eval(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`);
check("Esc closes the hint", !(await A.eval(hintOpen)));
await B.eval(`document.getElementById("channel-seal").click()`);
check("capsule click opens the hint again", await B.eval(hintOpen));
await B.eval(`document.getElementById("channel-seal").click()`);
check("second capsule click closes it", !(await B.eval(hintOpen)));
await B.eval(`document.getElementById("channel-seal").click()`);
await B.eval(`document.getElementById("feed-section").click()`);
check("click outside closes it", !(await B.eval(hintOpen)));
await B.eval(`document.getElementById("channel-text").value = "после ключей"; document.getElementById("channel-send").click()`);
await A.waitFor(`[...document.querySelectorAll("#feed .feed-text")].some((t) => t.textContent === "после ключей")`, "message arrives");
check("message goes through after key exchange", true);

// --- 2. перезагрузка ---
await A.reload();
await B.reload();
await A.waitFor(isReady, "A ready after reload");
await B.waitFor(isReady, "B ready after reload");
check("after reload: hint does not pop up again", !(await A.eval(hintOpen)) && !(await B.eval(hintOpen)));
check("after reload: same shapes as before", JSON.stringify(await A.eval(shapes)) === JSON.stringify(shapesA) && JSON.stringify(await B.eval(shapes)) === JSON.stringify(shapesA));
check("private key in IndexedDB is not extractable", await A.eval(`new Promise((resolve) => {
  const open = indexedDB.open("copypaste");
  open.onsuccess = () => {
    const get = open.result.transaction("channel-keys").objectStore("channel-keys").get(${JSON.stringify(slug)});
    get.onsuccess = () => { resolve(get.result.privateKey.extractable === false && get.result.role === "creator"); open.result.close(); };
  };
})`));

// --- 3. создатель не в сети ---
const C = await newDevice(`${BASE}/`);
const slug2 = await createChannel(C);
await C.goto(`${BASE}/note`);
const D = await newDevice(`${BASE}/c/${slug2}`);
await D.waitFor(`!document.getElementById("channel-secure").hidden`, "D sees pending");
await sleep(500);
const waiting = await D.eval(secureText);
check("joiner waits while creator is offline", waiting === "Обмен ключами: ждём второе устройство", waiting);
check("... capsule is grey, disabled, without shapes", await D.eval(`(() => { const b = document.getElementById("channel-seal"); return b.dataset.state === "pending" && b.disabled && b.querySelectorAll(".seal-shape").length === 0; })()`));
check("... and no hint before shapes exist", !(await D.eval(hintOpen)));
check("... and cannot send yet", await D.eval(`document.getElementById("channel-send").disabled && document.getElementById("channel-attach").disabled`));
await D.eval(`document.getElementById("channel-text").value = "рано"; document.getElementById("channel-text").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true }))`);
await sleep(300);
const early = await D.eval(`document.getElementById("status").textContent`);
check("... Ctrl+Enter explains instead of sending", early === "Подождите: устройства ещё обмениваются ключами", early);
await D.shot("3-joiner-waiting");
await C.goto(`${BASE}/c/${slug2}`);
await C.waitFor(isReady, "C ready when back");
await D.waitFor(isReady, "D ready when C is back");
check("exchange finishes when the creator returns", JSON.stringify(await C.eval(shapes)) === JSON.stringify(await D.eval(shapes)));

// --- 4. подмена обоих ключей посередине ---
const fakeJoiner = await rawKey();
const fakeCreator = await rawKey();
const E = await newDevice(`${BASE}/`);
const slug3 = await createChannel(E);
const F = await newDevice(`${BASE}/c/${slug3}`, {
  script: wsPatch({
    joinCommitment: commit(fakeJoiner),
    rewriteOut: `if (msg.type === "public_key") msg.key = ${JSON.stringify(b64(fakeJoiner))};`,
    rewriteIn: `if (msg.type === "peer_key") msg.key = ${JSON.stringify(b64(fakeCreator))};
      if (msg.type === "state" && msg.peer_public_key) msg.peer_public_key = ${JSON.stringify(b64(fakeCreator))};`,
  }),
});
await E.waitFor(isReady, "E ready under MITM");
await F.waitFor(isReady, "F ready under MITM");
const mitmE = await E.eval(shapes);
const mitmF = await F.eval(shapes);
check("full MITM: both say 'Зашифровано' but shapes differ", JSON.stringify(mitmE) !== JSON.stringify(mitmF), `${mitmE.join(",")} vs ${mitmF.join(",")}`);
await E.shot("4-mitm-creator");
await F.shot("5-mitm-joiner");

// --- 5. подменён только ключ второго устройства ---
const swapped = await rawKey();
const G = await newDevice(`${BASE}/`, {
  script: wsPatch({
    rewriteIn: `if (msg.type === "peer_key") msg.key = ${JSON.stringify(b64(swapped))};
      if (msg.type === "state" && msg.peer_public_key) msg.peer_public_key = ${JSON.stringify(b64(swapped))};`,
  }),
});
const slug4 = await createChannel(G);
await newDevice(`${BASE}/c/${slug4}`);
await G.waitFor(`${closedTitle} === "Ключи не сошлись"`, "G detects mismatch");
check("key not matching commitment: 'Ключи не сошлись'", true);
check("... and the device forgets the channel", await G.eval(`localStorage.getItem("copypaste:channel:${slug4}") === null`));
await G.shot("6-mismatch");

// --- 6. второй отпечаток после раскрытия ключа ---
const I = await newDevice(`${BASE}/`);
const slug5 = await createChannel(I);
await newDevice(`${BASE}/c/${slug5}`, {
  script: wsPatch({ rewriteOut: `if (msg.type === "public_key") msg = null;` }),
});
await I.waitFor(`${secureText} === "Обмен ключами…"`, "I revealed and waits");
await sleep(500);
await I.inject(wsPatch({
  rewriteIn: `if (msg.type === "state") msg.peer_key_commitment = ${JSON.stringify(commit(await rawKey()))};`,
}));
await I.reload();
await I.waitFor(`${closedTitle} === "Ключи не сошлись"`, "I refuses a second commitment");
check("creator refuses a second commitment after revealing its key", true);

// --- 7. нет ключа на устройстве ---
const K = await newDevice(`${BASE}/`);
await createChannel(K);
await K.eval(`new Promise((resolve) => { const r = indexedDB.deleteDatabase("copypaste"); r.onsuccess = r.onerror = r.onblocked = () => resolve(); })`);
await K.reload();
await K.waitFor(`${closedTitle} === "Нет ключа канала"`, "K has no key");
check("token without key: 'Нет ключа канала'", true);

// --- 8. телефон ---
const M = await newDevice(`${BASE}/`, { width: 375 });
const slug7 = await createChannel(M);
const N = await newDevice(`${BASE}/c/${slug7}`, { width: 375 });
await N.waitFor(isReady, "phone ready");
check("phone: hint pops up on a new device", await N.eval(hintOpen));
check("phone: no horizontal scroll with the hint open", await N.eval(`document.documentElement.scrollWidth <= 375`), String(await N.eval(`document.documentElement.scrollWidth`)));
const hintBox = await N.eval(`(() => { const r = document.getElementById("channel-hint").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; })()`);
check("phone: hint fits the screen", hintBox[0] >= 0 && hintBox[1] <= 375, hintBox);
await N.shot("7-phone-verify");
await N.eval(`document.getElementById("channel-hint-ok").click()`);
for (let i = 1; i <= 7; i++) {
  await N.eval(`(() => { const t = document.getElementById("channel-text"); t.value = "сообщение ${i}\\n".repeat(5); t.dispatchEvent(new Event("input")); document.getElementById("channel-send").click(); })()`);
  await N.waitFor(`document.querySelectorAll("#feed .feed-item").length === ${i}`, `phone message ${i}`);
  await sleep(600);
}
await N.eval(`window.scrollTo(0, document.documentElement.scrollHeight)`);
await sleep(300);
const stuck = await N.eval(`({ ...${sealBox}, scrolled: Math.round(scrollY) })`);
check("phone: capsule stays at the top while scrolling", stuck.scrolled > 300 && stuck.top >= 0 && stuck.top <= 12 && Math.abs(stuck.center - stuck.half) <= 1, stuck);
await N.shot("8-phone-scrolled");

finish();
