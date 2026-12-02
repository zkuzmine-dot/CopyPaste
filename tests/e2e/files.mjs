// Файлы в канале: на сервере только шифротекст, докачка после обрыва, подмена байта, 50 МБ
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";

import { check, compose, downloaded, finish, pairChannel, sleep, sql } from "./lib.mjs";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function storedFile(publicId) {
  const [key, name, type, size] = sql(
    `SELECT storage_key, name, content_type, size_bytes FROM stored_files WHERE public_id = '${publicId}'`,
  ).split("|");
  return { key, name, type, size: Number(size) };
}

function diskHasMarker(key, marker) {
  const [size, found] = compose(
    "exec", "-T", "app", "python", "-c",
    "import sys; data = open('/data/files/' + sys.argv[1], 'rb').read(); print(len(data), sys.argv[2].encode() in data)",
    key, marker,
  ).split(" ");
  return { size: Number(size), found: found === "True" };
}

const card = (name) => `[...document.querySelectorAll("#feed .file-card")].find((c) => c.querySelector(".file-name")?.textContent === ${JSON.stringify(name)})`;
const statusOf = (name) => `${card(name)}?.querySelector(".file-status")?.textContent`;

// Файл собирается в странице отправителя; возвращает SHA-256 исходных байтов
async function attach(device, { name, size, marker = null, random = false }) {
  return device.eval(`(async () => {
    const size = ${size};
    const bytes = new Uint8Array(size);
    if (${random}) {
      for (let o = 0; o < size; o += 65536) crypto.getRandomValues(bytes.subarray(o, Math.min(o + 65536, size)));
    }
    const marker = ${JSON.stringify(marker)};
    if (marker) {
      const m = new TextEncoder().encode(marker);
      for (let o = 0; o + m.length <= size; o += m.length * 3) bytes.set(m, o);
    }
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], ${JSON.stringify(name)}));
    const input = document.getElementById("channel-attach-input");
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
    return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
  })()`);
}

// --- 1. файл доходит, на сервере — только шифротекст ---
const MARKER = "МЕТКА-4521-секрет";
const NAME = "отчёт по проекту.txt";
const SIZE = 300 * 1024;
const { A, B } = await pairChannel();
const sha = await attach(B, { name: NAME, size: SIZE, marker: MARKER });
await A.waitFor(card(NAME), "A sees decrypted card", 30000);
await B.waitFor(`${statusOf(NAME)} === "Ждёт скачивания"`, "B own card");
check("receiver sees the real name from the encrypted description", true);
const shownSize = await A.eval(`${card(NAME)}.querySelector(".file-size").textContent`);
check("... and the real size", shownSize === "300 КБ", shownSize);
check("... no preview in the channel", await A.eval(`!document.querySelector("#feed .file-preview")`));
const fileId = sql(`SELECT public_id FROM stored_files WHERE origin = 'channel' ORDER BY id DESC LIMIT 1`);
const stored = storedFile(fileId);
const chunks = Math.ceil(SIZE / 65536);
check("server: generic name and type", stored.name === "file" && stored.type === "application/octet-stream", `${stored.name}, ${stored.type}`);
check("server: size = file + 16 bytes per chunk", stored.size === SIZE + 16 * chunks, `${stored.size} = ${SIZE} + 16 × ${chunks}`);
const disk = diskHasMarker(stored.key, MARKER);
check("disk: no plaintext marker in the stored bytes", disk.size === stored.size && !disk.found, `size ${disk.size}, marker found: ${disk.found}`);
const nameInDb = sql(`SELECT count(*) FROM messages WHERE position(convert_to('${NAME}', 'UTF8') in payload) > 0`);
check("database: file name not in the description bytes", nameInDb === "0", nameInDb);
await A.shot("1-receiver-card");
await A.eval(`${card(NAME)}.querySelector(".file-actions button").click()`);
await A.waitFor(`${statusOf(NAME)} === "Скачано"`, "A downloaded");
check("saved file equals the original", sha256(await downloaded(A, NAME, SIZE)) === sha);
await B.waitFor(`${statusOf(NAME)} === "Получатель скачал файл"`, "B notified");
check("sender sees 'Получатель скачал файл'", true);

// --- 2. обрыв и докачка ---
// Первый запрос файла рвётся после 1 МБ, как при обрыве связи; следующий идёт как есть
const cutOnce = `(() => {
  window.__downloadRanges = [];
  let cut = false;
  const originalFetch = window.fetch;
  window.fetch = async (input, init) => {
    const response = await originalFetch(input, init);
    const isGet = (init?.method ?? "GET") === "GET";
    if (!isGet || typeof input !== "string" || !input.startsWith("/api/files/")) return response;
    window.__downloadRanges.push(init?.headers?.Range ?? null);
    if (cut) return response;
    cut = true;
    const reader = response.body.getReader();
    const limit = 1000000;
    let passed = 0;
    const body = new ReadableStream({
      async pull(controller) {
        if (passed >= limit) {
          reader.cancel();
          controller.error(new TypeError("network error"));
          return;
        }
        const { done, value } = await reader.read();
        if (done) return controller.close();
        const part = value.subarray(0, limit - passed);
        passed += part.length;
        controller.enqueue(part);
      },
    });
    return new Response(body, { status: response.status, headers: response.headers });
  };
})();`;
const R = await pairChannel({ creator: { script: cutOnce } });
const BIG = "фото с телефона.bin";
const BIG_SIZE = 3 * 1024 * 1024;
const bigSha = await attach(R.B, { name: BIG, size: BIG_SIZE, random: true });
await R.A.waitFor(`${card(BIG)}?.querySelector(".file-actions button")`, "R.A sees big card", 30000);
await R.A.eval(`${card(BIG)}.querySelector(".file-actions button").click()`);
await R.A.waitFor(`${card(BIG)}.querySelector(".file-actions button")?.textContent === "Продолжить"`, "interrupted", 30000);
const partial = await R.A.eval(`${card(BIG)}.querySelector(".progress-bar").style.width`);
check("download interrupted mid-way: 'Продолжить'", partial !== "0%" && partial !== "100%", partial);
check("... nothing confirmed yet", (await R.B.eval(statusOf(BIG))) === "Ждёт скачивания");
await R.A.eval(`${card(BIG)}.querySelector(".file-actions button").click()`);
await R.A.waitFor(`${statusOf(BIG)} === "Скачано"`, "R.A resumed", 60000);
const ranges = await R.A.eval(`window.__downloadRanges`);
check("resume asked only for the rest (Range)", JSON.stringify(ranges) === JSON.stringify([null, "bytes=1000000-"]), ranges);
check("resumed download decrypts to the original", sha256(await downloaded(R.A, BIG, BIG_SIZE)) === bigSha);

// --- 3. подменённый по дороге байт ---
const tamper = `(() => {
  const originalFetch = window.fetch;
  window.fetch = async (input, init) => {
    const response = await originalFetch(input, init);
    const isGet = (init?.method ?? "GET") === "GET";
    if (!isGet || typeof input !== "string" || !input.startsWith("/api/files/") || !response.ok) return response;
    const bytes = new Uint8Array(await response.arrayBuffer());
    bytes[100] ^= 1;
    return new Response(bytes, { status: response.status, headers: response.headers });
  };
})();`;
const T = await pairChannel({ creator: { script: tamper } });
const TAMPERED = "договор.pdf";
await attach(T.B, { name: TAMPERED, size: 100 * 1024, random: true });
await T.A.waitFor(`${card(TAMPERED)}?.querySelector(".file-actions button")`, "T.A sees card", 30000);
await T.A.eval(`${card(TAMPERED)}.querySelector(".file-actions button").click()`);
await T.A.waitFor(`${statusOf(TAMPERED)} === "Файл повреждён или подменён"`, "tamper detected");
check("tampered byte: 'Файл повреждён или подменён'", true);
check("... button offers 'Скачать заново'", (await T.A.eval(`${card(TAMPERED)}.querySelector(".file-actions button").textContent`)) === "Скачать заново");
await sleep(1000);
check("... nothing saved", !existsSync(path.join(T.A.downloads, TAMPERED)));
const waiting = await T.B.eval(statusOf(TAMPERED));
check("... receipt not confirmed: sender still waits", waiting === "Ждёт скачивания", waiting);
await T.A.shot("2-tampered");

// --- 4. файл на 50 МБ ---
const HUGE = "архив.zip";
const HUGE_SIZE = 50 * 1024 * 1024;
const hugeSha = await attach(B, { name: HUGE, size: HUGE_SIZE, random: true });
await A.waitFor(`${card(HUGE)}?.querySelector(".file-actions button")`, "A sees 50 MB card", 120000);
await A.eval(`${card(HUGE)}.querySelector(".file-actions button").click()`);
await A.waitFor(`${statusOf(HUGE)} === "Скачано"`, "A downloaded 50 MB", 120000);
check("50 MB file goes through and decrypts to the original", sha256(await downloaded(A, HUGE, HUGE_SIZE, 120000)) === hugeSha);

finish();
