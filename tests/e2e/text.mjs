// Шифрование текста в канале: доходит до собеседника, в базе только шифротекст, подмена ловится
import { check, finish, pairChannel, sql } from "./lib.mjs";

const hasText = (text) => `[...document.querySelectorAll("#feed .feed-text")].some((t) => t.textContent === ${JSON.stringify(text)})`;

async function sendFrom(device, text) {
  await device.eval(`(() => {
    const area = document.getElementById("channel-text");
    area.value = ${JSON.stringify(text)};
    area.dispatchEvent(new Event("input"));
    document.getElementById("channel-send").click();
  })()`);
}

// --- 1. текст доходит, а в базе его нет ---
const PHRASE = "секретная фраза 4521";
const { A, B, slug } = await pairChannel();
await sendFrom(B, PHRASE);
await A.waitFor(hasText(PHRASE), "A decrypts");
await B.waitFor(hasText(PHRASE), "B sees own message");
check("receiver decrypts the text", true);
check("... copy button appears once decrypted", await A.eval(`!document.querySelector("#feed .feed-item button").hidden`));
check("sender's field is cleared", (await B.eval(`document.getElementById("channel-text").value`)) === "");
const [withPhrase, total, minLength] = sql(
  `SELECT count(*) FILTER (WHERE position(convert_to('${PHRASE}', 'UTF8') in m.payload) > 0), count(*), min(length(m.payload)) ` +
    `FROM messages m JOIN channels c ON c.id = m.channel_id WHERE c.slug = '${slug}'`,
).split("|").map(Number);
const phraseBytes = Buffer.byteLength(PHRASE);
check("database: message stored, phrase not in it", total === 1 && withPhrase === 0, `rows=${total}, with phrase=${withPhrase}`);
check("database: nonce + ciphertext + tag", minLength === 12 + phraseBytes + 16, `${minLength} = 12 + ${phraseBytes} + 16`);
await A.shot("1-receiver");

// --- 2. после перезагрузки текст расшифровывается снова ---
await A.reload();
await A.waitFor(hasText(PHRASE), "A decrypts after reload");
check("after reload: text decrypted again", true);

// --- 3. смена ролей: новый отправитель пишет, второй читает ---
await A.eval(`document.getElementById("become-sender").click()`);
await A.waitFor(`!document.getElementById("channel-compose").hidden`, "A is sender");
await sendFrom(A, "ответ после смены ролей");
await B.waitFor(hasText("ответ после смены ролей"), "B decrypts reply");
check("after role swap: the other device decrypts", true);

// --- 4. самый длинный текст ---
const LONG = "€".repeat(100000);
await sendFrom(A, LONG);
await B.waitFor(`[...document.querySelectorAll("#feed .feed-text")].some((t) => t.textContent.length === 100000)`, "long text arrives", 30000);
check("100 000 three-byte characters go through", await B.eval(hasText(LONG)));

// --- 5. подменённый шифротекст ---
const tamper = `(() => {
  const Original = window.WebSocket;
  window.WebSocket = class extends Original {
    addEventListener(type, listener, options) {
      if (type !== "message") return super.addEventListener(type, listener, options);
      return super.addEventListener(type, (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === "message" && msg.payload) {
          // Середина строки: у последнего знака base64 часть битов не значащие
          const middle = msg.payload[20];
          msg.payload = msg.payload.slice(0, 20) + (middle === "A" ? "B" : "A") + msg.payload.slice(21);
        }
        listener(new MessageEvent("message", { data: JSON.stringify(msg) }));
      }, options);
    }
  };
})();`;
const T = await pairChannel({ creator: { script: tamper } });
await sendFrom(T.B, "подменят по дороге");
await T.A.waitFor(hasText("Не удалось расшифровать сообщение"), "A rejects tampered");
check("tampered ciphertext: 'Не удалось расшифровать сообщение'", true);
check("... and no copy button for it", await T.A.eval(`document.querySelector("#feed .feed-item button").hidden`));
check("... while the sender sees its text", await T.B.eval(hasText("подменят по дороге")));
await T.A.shot("2-tampered");

finish();
