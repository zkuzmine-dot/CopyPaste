// Одноразовый файл заметки: сервер замирает посреди скачивания, страница предлагает
// «Продолжить» и докачивает с того же места. Ставит контейнер app на паузу (docker compose pause)
import { BASE, check, compose, downloaded, finish, newDevice, sleep } from "./lib.mjs";

// Больше буферов сокетов: иначе файл целиком уйдёт в них ещё до паузы сервера
const payload = Buffer.alloc(40 * 1024 * 1024);
for (let i = 0; i < payload.length; i++) payload[i] = (i * 2654435761) >>> 24;

const fileId = (await (await fetch(`${BASE}/api/files?name=big.bin`, { method: "POST", body: payload })).json()).id;
const note = await (
  await fetch(`${BASE}/api/notes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "большой файл", file_ids: [fileId], burn_after_read: true }),
  })
).json();

const D = await newDevice(`${BASE}/n/${note.slug}`);
const button = `document.querySelector("#note-files .file-actions button")`;
const status = `document.querySelector("#note-files .file-status")?.textContent`;
const progress = `document.querySelector("#note-files .progress-bar").style.width`;
const cardClass = (name) => `document.querySelector("#note-files .file-card").classList.contains("${name}")`;

await D.eval(`document.getElementById("burn-reveal").click()`);
await D.waitFor(button, "one-time card", 30000);
await D.network({ downloadThroughput: 2 * 1024 * 1024 });
await D.eval(`${button}.click()`);
await sleep(2500);
// Сервер «замирает»: соединение открыто, но данных нет — так выглядит подвисшая сеть
compose("pause", "app");
const pausedAt = Date.now();
try {
  await D.waitFor(`${button}?.textContent === "Продолжить"`, "interrupted", 60000);
} finally {
  compose("unpause", "app");
}
const stalledAt = await D.eval(progress);
check("stalled download offers 'Продолжить'", stalledAt !== "0%" && stalledAt !== "100%", `after ${Math.round((Date.now() - pausedAt) / 1000)} s, at ${stalledAt}`);
const interruptedText = await D.eval(status);
check("... explains it can resume from the same place", interruptedText === "Связь оборвалась. Можно продолжить с того же места", interruptedText);
check("... card marked interrupted", await D.eval(cardClass("interrupted")));
const forged = (await fetch(`${BASE}/api/files/${fileId}?exp=1&sig=x`)).status;
check("server still has the file (forged link → 403, not 410)", forged === 403, String(forged));

await D.network({ downloadThroughput: -1 });
await D.eval(`${button}.click()`);
await D.waitFor(`${status} === "Скачано"`, "resumed", 60000);
check("resume finishes: 'Скачано'", true);
check("... card received, not interrupted", (await D.eval(cardClass("received"))) && !(await D.eval(cardClass("interrupted"))));
check("saved file equals the original", (await downloaded(D, "big.bin", payload.length)).equals(payload));
await D.shot("resume");

finish();
