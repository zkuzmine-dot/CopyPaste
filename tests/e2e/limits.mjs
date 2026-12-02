// Настройки сервера на сайте: предел срока хранения (нет «Навсегда», выбран самый долгий
// срок), ссылки «Пожаловаться» с адресом страницы, отказ по лимиту новых заметок.
// /api/config подменяется в браузере: сценарий не зависит от .env запущенного приложения
import { BASE, check, finish, newDevice } from "./lib.mjs";

const EMAIL = "abuse@example.com";
const DAY = 86400;
const WEEK = 7 * DAY;

// Свой ответ на /api/config; с window.__notes429 сервер «отказывает» в новой заметке
function stub(config) {
  return `(() => {
    const config = ${JSON.stringify(config)};
    const realFetch = window.fetch;
    const json = (status, body) =>
      Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
    window.fetch = (input, init = {}) => {
      const url = new URL(typeof input === "string" ? input : input.url, location.href);
      if (url.pathname === "/api/config") return json(200, config);
      if (url.pathname === "/api/notes" && init.method === "POST" && window.__notes429) {
        return json(429, { detail: "Too many new notes" });
      }
      return realFetch(input, init);
    };
  })();`;
}

const expiry = `(() => ({
  values: [...document.querySelectorAll("#expiry input")].map((input) => Number(input.value)),
  labels: [...document.querySelectorAll("#expiry span")].map((span) => span.textContent),
  checked: Number(document.querySelector("#expiry input:checked").value),
}))()`;
const text = (id) => `document.getElementById("${id}").textContent.replace(/\\s+/g, " ").trim()`;
const hidden = (id) => `document.getElementById("${id}").hidden`;
// Письмо собирается в момент нажатия; переход по mailto: отменяем
const mail = `(() => {
  const link = document.getElementById("footer-abuse");
  link.addEventListener("click", (event) => event.preventDefault(), { once: true });
  link.click();
  const url = new URL(link.href);
  return { to: url.pathname, subject: url.searchParams.get("subject"), body: url.searchParams.get("body") };
})()`;

const config = await (await fetch(`${BASE}/api/config`)).json();
check(
  "the running app answers /api/config",
  "note_max_ttl_seconds" in config && "abuse_email" in config,
  JSON.stringify(config),
);

// Без предела и адреса — как раньше
const D = await newDevice(`${BASE}/note`, { script: stub({ note_max_ttl_seconds: null, abuse_email: null }) });
let options = await D.eval(expiry);
check("no limit: five terms, 'Навсегда' chosen", JSON.stringify(options.values) === JSON.stringify([0, 600, 3600, DAY, WEEK]) && options.checked === 0, JSON.stringify(options));
check("no limit: FAQ mentions keeping forever", (await D.eval(text("faq-ttl"))).includes("или бессрочно"), "");
check("no abuse email: no 'Пожаловаться' anywhere", (await D.eval(hidden("footer-abuse"))) && (await D.eval(hidden("faq-abuse"))), "");

// Предел 30 дней и адрес для жалоб
const L = await newDevice(`${BASE}/note`, { script: stub({ note_max_ttl_seconds: 30 * DAY, abuse_email: EMAIL }) });
await L.waitFor(`!document.querySelector('#expiry input[value="0"]')`, "forever removed");
options = await L.eval(expiry);
check("limit: 'Навсегда' removed, '1 неделя' chosen", JSON.stringify(options.values) === JSON.stringify([600, 3600, DAY, WEEK]) && options.checked === WEEK, JSON.stringify(options));
check("limit: options summary says '1 неделя'", (await L.eval(text("options-summary"))) === "1 неделя", await L.eval(text("options-summary")));
check("limit: FAQ says up to a week, nothing about forever", (await L.eval(text("faq-ttl"))).startsWith("Сколько выберете: от 10 минут до недели."), await L.eval(text("faq-ttl")));
check("abuse: footer link shown", !(await L.eval(hidden("footer-abuse"))) && (await L.eval(text("footer-abuse"))) === "Пожаловаться", "");
check(
  "abuse: FAQ answer with the address",
  !(await L.eval(hidden("faq-abuse"))) && (await L.eval(text("faq-abuse-email"))) === EMAIL && (await L.eval(`document.getElementById("faq-abuse-email").href`)) === `mailto:${EMAIL}`,
  "",
);
let letter = await L.eval(mail);
check("abuse from a new note: letter without a link", letter.to === EMAIL && letter.subject === "Жалоба на CopyPaste" && letter.body.startsWith("Ссылка на заметку или канал:"), JSON.stringify(letter));

await L.type("#text", "заметка со сроком");
await L.eval(`document.getElementById("save").click()`);
await L.waitFor(`/^\\/n\\/[a-z0-9]{8}$/.test(location.pathname)`, "note saved");
const slug = await L.eval(`location.pathname.slice(3)`);
check("saved with the chosen week", (await L.eval(text("info"))).startsWith("Хранится до"), await L.eval(text("info")));
const saved = await (await fetch(`${BASE}/api/notes/${slug}`)).json();
const days = (new Date(saved.expires_at) - Date.now()) / 1000 / DAY;
check("server keeps it about 7 days", days > 6.9 && days <= 7, days.toFixed(3));
letter = await L.eval(mail);
check("abuse from the note page: letter carries its link", letter.body.startsWith(`Ссылка: ${BASE}/n/${slug}`), JSON.stringify(letter.body));
await L.goto(`${BASE}/about#privacy`);
await L.shot("about-privacy-ru");

await L.goto(`${BASE}/n/${slug}`);
await L.waitFor(`!document.getElementById("footer-abuse").hidden`, "config loaded");
await L.eval(`document.getElementById("lang-toggle").click()`);
options = await L.eval(expiry);
check("English: no 'Forever', '1 week' chosen", !options.labels.includes("Forever") && options.checked === WEEK && (await L.eval(text("options-summary"))) === "1 week", JSON.stringify(options.labels));
check("English: FAQ says up to a week", (await L.eval(text("faq-ttl"))).startsWith("As long as you choose: from 10 minutes to a week."), await L.eval(text("faq-ttl")));
check("English: footer says 'Report abuse'", (await L.eval(text("footer-abuse"))) === "Report abuse", "");
letter = await L.eval(mail);
check("English: letter in English with the link", letter.subject === "Abuse report: CopyPaste" && letter.body.startsWith(`Link: ${BASE}/n/${slug}`) && letter.body.includes("What is wrong:"), JSON.stringify(letter));

await L.eval(`window.__notes429 = true`);
await L.eval(`document.getElementById("save").click()`);
await L.waitFor(`document.getElementById("status").textContent.trim() !== ""`, "status shown");
check("too many new notes: clear message", (await L.eval(text("status"))) === "Too many new notes. Try again later", await L.eval(text("status")));
await L.goto(`${BASE}/about#privacy`);
await L.shot("about-privacy-en");

// Предел меньше недели: самый долгий срок — день
const S = await newDevice(`${BASE}/note`, { script: stub({ note_max_ttl_seconds: 3 * DAY, abuse_email: null }) });
await S.waitFor(`!document.querySelector('#expiry input[value="0"]')`, "forever removed");
options = await S.eval(expiry);
check("3-day limit: up to '1 день', it is chosen", JSON.stringify(options.values) === JSON.stringify([600, 3600, DAY]) && options.checked === DAY, JSON.stringify(options));
check("3-day limit: FAQ says up to a day", (await S.eval(text("faq-ttl"))).startsWith("Сколько выберете: от 10 минут до дня."), await S.eval(text("faq-ttl")));

// Подвал на телефоне: новые ссылки переносятся, а не вылезают за край
const P = await newDevice(`${BASE}/about`, { width: 375, height: 800, script: stub({ note_max_ttl_seconds: 30 * DAY, abuse_email: EMAIL }) });
await P.waitFor(`!document.getElementById("footer-abuse").hidden`, "config loaded");
const overflow = await P.eval(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
check("phone: no horizontal scroll with the new footer links", overflow <= 0, `${overflow}px`);
await P.eval(`document.querySelector(".footer").scrollIntoView()`);
await P.shot("footer-phone");

finish();
