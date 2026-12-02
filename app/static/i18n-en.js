// Английский словарь: русский текст интерфейса → английский. Параметры {name} — те же,
// формы {n:one|other} — по правилам английского. Полноту сверяет tests/js/i18n.test.js

const EN_MESSAGES = {
  // шапка и главная
  "Разделы": "Sections",
  "Заметка": "Note",
  "Канал": "Channel",
  "Тёмная тема": "Dark theme",
  "CopyPaste: заметки и обмен между устройствами": "CopyPaste: notes and sharing between devices",
  "Текст и до 10 файлов по ссылке или QR-коду. Срок хранения, одноразовое чтение, пароль.":
    "Text and up to 10 files via a link or QR code. Expiry, one-time reading, password.",
  "Текст и файлы между двумя устройствами в реальном времени. Сквозное шифрование, сообщения живут несколько минут.":
    "Text and files between two devices in real time. End-to-end encrypted, messages live a few minutes.",
  "Новая заметка": "New note",
  "Открыть канал": "Open a channel",
  "Код канала": "Channel code",
  "8 символов или ссылка": "8 characters or a link",
  "Подключиться": "Connect",
  "Код показан на втором устройстве под QR-кодом.": "The code is shown on the other device under the QR code.",
  "Страница не найдена": "Page not found",
  "Такого адреса на сайте нет. Проверьте ссылку или начните с главной.":
    "There is no such page on the site. Check the link or start from the home page.",

  // заметка: экраны перед просмотром
  "Заметка удалится после просмотра": "The note will be deleted after viewing",
  "Открыть её можно только один раз. Если текст понадобится позже, скопируйте его.":
    "It can be opened only once. If you need the text later, copy it.",
  "Показать заметку": "Show note",
  "Заметка защищена паролем": "The note is password protected",
  "Пароль": "Password",
  "Открыть": "Open",
  "Открыть через {wait}": "Open in {wait}",
  "Проверяю…": "Checking…",
  "Заметка не найдена": "Note not found",
  "Срок её хранения истёк, её уже прочитали или в ссылке ошибка.":
    "It has expired, has already been read, or the link is wrong.",
  "Заметку можно открыть только один раз, потом она удалится.":
    "The note can be opened only once, then it is deleted.",
  "В заметке 1 файл. Он откроется вместе с текстом.": "The note has 1 file. It opens together with the text.",
  "В заметке {count} {count:файл|файла|файлов}. Они откроются вместе с текстом.":
    "The note has {count} {count:file|files}. They open together with the text.",
  "В заметке 1 файл. После открытия его можно скачать один раз в течение 10 минут.":
    "The note has 1 file. After opening, it can be downloaded once within 10 minutes.",
  "В заметке {count} {count:файл|файла|файлов}. После открытия каждый можно скачать один раз в течение 10 минут.":
    "The note has {count} {count:file|files}. After opening, each can be downloaded once within 10 minutes.",
  "Неверный пароль": "Wrong password",
  "Неверный пароль. Попытки закончились, попробуйте позже": "Wrong password. No attempts left, try again later",
  "Неверный пароль. Осталось {left} {left:попытка|попытки|попыток}":
    "Wrong password. {left} {left:attempt|attempts} left",
  "Пароль: от {min} до {max} символов": "Password: {min} to {max} characters",
  "Проверка пароля временно недоступна. Попробуйте через минуту":
    "Password check is temporarily unavailable. Try again in a minute",
  "Слишком много неверных попыток": "Too many wrong attempts",
  "Слишком много неверных попыток. Попробуйте позже": "Too many wrong attempts. Try again later",

  // заметка: редактор
  "Защищена паролем": "Password protected",
  "Удалится после прочтения": "Deleted after reading",
  "Хранится до {date}": "Kept until {date}",
  "Хранится бессрочно": "Kept forever",
  "Заметка удалена с сервера. Это был единственный просмотр":
    "The note has been deleted from the server. This was the only view",
  "Поделиться заметкой": "Share the note",
  "QR-код со ссылкой на заметку": "QR code with a link to the note",
  "Ссылка на заметку": "Link to the note",
  "Скопировать": "Copy",
  "Скачать QR-код": "Download QR code",
  "QR-код открывает заметку на телефоне": "The QR code opens the note on a phone",
  "Вставьте текст или перетащите сюда файлы": "Paste text or drop files here",
  "Файлы": "Files",
  "Прикрепить": "Attach",
  "{count} из {max}": "{count} of {max}",
  "Параметры": "Options",
  "Срок хранения": "Keep for",
  "Навсегда": "Forever",
  "10 минут": "10 minutes",
  "1 час": "1 hour",
  "1 день": "1 day",
  "1 неделя": "1 week",
  "Чтение": "Reading",
  "Удалить после первого прочтения": "Delete after first reading",
  "одноразовая": "one-time",
  "с паролем": "with password",
  "Необязательно": "Optional",
  "Показать": "Show",
  "Скрыть": "Hide",
  "Текст и файлы будут зашифрованы. Забытый пароль не восстановить.":
    "Text and files will be encrypted. A forgotten password cannot be recovered.",
  "сохраняет заметку": "saves the note",
  "Скопировать текст": "Copy text",
  "Сохранить": "Save",
  "Сохраняю…": "Saving…",
  "Загружаются файлы…": "Uploading files…",
  "Сохранено": "Saved",
  "Сохранено, ссылка скопирована": "Saved, link copied",
  "Каждый файл можно скачать один раз в течение 10 минут.": "Each file can be downloaded once within 10 minutes.",
  "Скачать файлы можно будет после ввода пароля.": "Files can be downloaded after entering the password.",
  "В заметке не больше {max} файлов": "A note can have up to {max} files",
  "Добавлены первые {room}: в заметке не больше {max} файлов":
    "Added the first {room}: a note can have up to {max} files",
  "Уберите файлы с ошибкой или загрузите их снова": "Remove the failed files or upload them again",
  "Добавьте текст или файл": "Add text or a file",
  "Нечего копировать: поле пустое": "Nothing to copy: the field is empty",
  "Текст скопирован": "Text copied",
  "Не удалось скопировать": "Could not copy",
  "Ссылка скопирована": "Link copied",
  "Не удалось скопировать. Ссылка выделена, скопируйте её вручную":
    "Could not copy. The link is selected, copy it manually",
  "Заметка не найдена или срок её жизни истёк": "Note not found or expired",
  "Часть файлов устарела. Уберите их и загрузите заново": "Some files have expired. Remove them and upload again",
  "Некорректные данные": "Invalid data",
  "Некорректные данные: {detail}": "Invalid data: {detail}",
  "Ошибка сервера ({status})": "Server error ({status})",
  "Слишком много новых заметок. Попробуйте позже": "Too many new notes. Try again later",
  "Нет связи с сервером": "No connection to the server",

  // файлы
  "{bytes} Б": "{bytes} B",
  "КБ": "KB",
  "МБ": "MB",
  "ГБ": "GB",
  "файл": "file",
  "Убрать файл": "Remove file",
  "Пустой файл": "Empty file",
  "Больше {size}": "Larger than {size}",
  "Канал недоступен": "Channel unavailable",
  "Загружать может только отправитель": "Only the sender can upload",
  "Слишком много загрузок. Подождите минуту": "Too many uploads. Wait a minute",
  "Хранилище переполнено": "Storage is full",
  "Загрузка отменена": "Upload cancelled",
  "Повторить": "Retry",
  "Шифруется…": "Encrypting…",
  "Не удалось зашифровать файл": "Could not encrypt the file",
  "Загружен": "Uploaded",
  "Скачать": "Download",
  "Скачивается…": "Downloading…",
  "Скачано": "Downloaded",
  "Скачать заново": "Download again",
  "Продолжить": "Resume",
  "Связь оборвалась. Можно продолжить с того же места": "Connection lost. You can resume from the same point",
  "Файл повреждён или подменён": "The file is damaged or tampered with",
  "Файл больше недоступен": "The file is no longer available",

  // канал
  "Канал работает только по HTTPS": "Channels work only over HTTPS",
  "Не удалось создать канал ({status})": "Could not create a channel ({status})",
  "Нужен защищённый адрес": "A secure address is required",
  "Канал шифрует сообщения в браузере, а браузер даёт шифрование только по HTTPS.":
    "The channel encrypts messages in the browser, and browsers allow encryption only over HTTPS.",
  "На главную": "Home page",
  "Нет ключа канала": "No channel key",
  "Ключ хранится только в браузере, где канал открыли, а здесь его нет.":
    "The key is stored only in the browser where the channel was opened, and it is not here.",
  "Канал не найден": "Channel not found",
  "Он закрылся из-за бездействия или в ссылке ошибка.": "It closed due to inactivity, or the link is wrong.",
  "Канал уже занят": "Channel is full",
  "К этому каналу уже подключены два устройства.": "Two devices are already connected to this channel.",
  "Не удалось подключиться": "Could not connect",
  "Ошибка сервера ({status}).": "Server error ({status}).",
  "Нет связи с сервером.": "No connection to the server.",
  "Подключение…": "Connecting…",
  "Нет связи, переподключение через {seconds} с…": "No connection, reconnecting in {seconds} s…",
  "Канал закрыт": "Channel closed",
  "Канал закрылся из-за бездействия.": "The channel closed due to inactivity.",
  "Нет доступа к каналу": "No access to the channel",
  "Это устройство больше не участник канала.": "This device is no longer a member of the channel.",
  "Канал открыт в другой вкладке": "Channel is open in another tab",
  "Здесь он отключён: одно устройство подключается только из одной вкладки.":
    "It is disconnected here: a device can connect from one tab only.",
  "Открыть здесь": "Open here",
  "Открыть новый канал": "Open a new channel",
  "Сообщение слишком большое, сервер его не принял": "The message is too large, the server rejected it",
  "Подключите второе устройство": "Connect the second device",
  "QR-код для второго устройства": "QR code for the second device",
  "Отсканируйте QR-код камерой телефона.": "Scan the QR code with your phone camera.",
  "Или введите код на главной странице:": "Or enter the code on the home page:",
  "Или отправьте ссылку:": "Or send the link:",
  "Ждём второе устройство": "Waiting for the second device",
  "Второе устройство в сети": "Second device online",
  "Второе устройство не в сети": "Second device offline",
  "Вы отправитель": "You are the sender",
  "Вы получатель": "You are the receiver",
  "Теперь вы отправитель": "You are now the sender",
  "Теперь вы получатель": "You are now the receiver",
  "Стать отправителем": "Become the sender",
  "Сообщение": "Message",
  "Текст или файлы для второго устройства. Ctrl+Enter отправляет":
    "Text or files for the second device. Ctrl+Enter sends",
  "Отправить": "Send",
  "Сообщения": "Messages",
  "сначала новые": "newest first",
  "Текст живёт 1 минуту, файл 5 минут или до скачивания": "Text lives 1 minute, a file 5 minutes or until downloaded",
  "Сообщений пока нет.": "No messages yet.",
  "исчезнет через {rest}": "disappears in {rest}",
  "Ждёт скачивания": "Waiting to be downloaded",
  "Получатель скачал файл": "The receiver downloaded the file",
  "Ждёт связи…": "Waiting for connection…",
  "Отправляется…": "Sending…",
  "Нечего отправлять: поле пустое": "Nothing to send: the field is empty",
  "Нет связи с каналом": "No connection to the channel",
  "Код: 8 латинских букв и цифр": "Code: 8 Latin letters and digits",
  "Не удалось скопировать ссылку": "Could not copy the link",
  "Не удалось расшифровать сообщение": "Could not decrypt the message",
  "Не удалось расшифровать описание файла": "Could not decrypt the file description",
  "Отправлять может только отправитель": "Only the sender can send",
  "Вы уже отправитель": "You are already the sender",
  "Слишком часто. Подождите секунду": "Too fast. Wait a second",
  "Файл не отправлен: его уже отправили или загрузка устарела":
    "File not sent: it was already sent or the upload expired",
  "Сервер не принял сообщение: {detail}": "The server rejected the message: {detail}",

  // шифрование канала
  "Подождите: устройства ещё обмениваются ключами": "Wait: the devices are still exchanging keys",
  "Обмен ключами сбился. Обновите страницу": "Key exchange failed. Reload the page",
  "Не удалось обменяться ключами": "Could not exchange keys",
  "Ключи не сошлись": "Keys do not match",
  "Кто-то мог вмешаться в обмен ключами, поэтому этот канал небезопасен. Откройте новый.":
    "Someone may have interfered with the key exchange, so this channel is not safe. Open a new one.",
  "Зашифровано": "Encrypted",
  "Обмен ключами…": "Exchanging keys…",
  "Обмен ключами: ждём второе устройство": "Key exchange: waiting for the second device",
  "Сравните эти фигуры со вторым устройством. Если совпадают, переписку никто не читает. Если различаются, ничего не отправляйте и откройте новый канал.":
    "Compare these shapes with the other device. If they match, no one is reading your messages. If they differ, send nothing and open a new channel.",
  "Понятно": "Got it",
  "круг": "circle",
  "квадрат": "square",
  "треугольник": "triangle",
  "ромб": "diamond",
  "пятиугольник": "pentagon",
  "шестиугольник": "hexagon",
  "звезда": "star",
  "плюс": "plus",
  "крестик": "cross",
  "сердце": "heart",
  "полумесяц": "crescent",
  "стрелка": "arrow",
  "полукруг": "semicircle",
  "капля": "drop",
  "молния": "lightning",
  "трапеция": "trapezoid",
  "залитый": "filled",
  "залитая": "filled",
  "залитое": "filled",
  "контурный": "outline",
  "контурная": "outline",
  "контурное": "outline",

  // о сервисе
  "О сервисе": "About",
  "Как это работает": "How it works",
  "Вставьте текст или перетащите файлы.": "Paste text or drop files.",
  "Выберите срок и, если нужно, пароль.": "Choose how long to keep it and, if needed, a password.",
  "Сохраните, и ссылка скопируется сама.": "Save, and the link is copied automatically.",
  "Откройте её на другом устройстве или по QR-коду.": "Open it on another device or via the QR code.",
  "Откройте канал.": "Open a channel.",
  "На втором устройстве отсканируйте QR-код или введите код.":
    "On the second device, scan the QR code or enter the code.",
  "Отправитель шлёт текст и файлы, получатель видит их сразу.":
    "The sender sends text and files, the receiver sees them instantly.",
  "Если хотите, сравните фигуры вверху канала на обоих устройствах.":
    "If you like, compare the shapes at the top of the channel on both devices.",
  "Безопасность": "Security",
  "Канал шифруется сквозным образом (": "The channel is end-to-end encrypted (",
  "): текст и файлы шифруются на одном устройстве и расшифровываются только на другом. Сервер пересылает зашифрованные данные и прочитать их не может.":
    "): text and files are encrypted on one device and decrypted only on the other. The server relays encrypted data and cannot read it.",
  "Чтобы убедиться, что посередине никого нет, сравните четыре фигуры вверху канала на обоих устройствах.":
    "To make sure no one is in the middle, compare the four shapes at the top of the channel on both devices.",
  "Заметка с паролем шифруется ключом из пароля (Argon2id +":
    "A note with a password is encrypted with a key derived from the password (Argon2id +",
  "). Сам пароль не хранится.": "). The password itself is not stored.",
  "Заметки шифруются на сервере, а не сквозным образом: в момент сохранения и открытия текст проходит через сервер.":
    "Notes are encrypted on the server, not end-to-end: when saving and opening, the text passes through the server.",
  "После 5 неверных паролей заметка блокируется на минуту, после 10 с одного адреса ввод замораживается на 15 минут.":
    "After 5 wrong passwords the note is locked for a minute; after 10 from one address, input is frozen for 15 minutes.",
  "Ссылки на файлы подписаны и действуют ограниченное время. Одноразовые файлы удаляются после скачивания.":
    "File links are signed and valid for a limited time. One-time files are deleted after download.",
  "Превью есть только у картинок в заметках: PNG, JPEG, GIF и WebP. Остальные файлы всегда скачиваются, а не открываются в браузере.":
    "Only images in notes have a preview: PNG, JPEG, GIF and WebP. Other files are always downloaded, not opened in the browser.",
  "Конфиденциальность": "Privacy",
  "Регистрации нет: сервис не знает, кто вы. Cookie, аналитики и чужих скриптов тоже нет, шрифты и скрипты загружаются с этого же сервера.":
    "No sign-up: the service does not know who you are. There are no cookies, analytics or third-party scripts either: fonts and scripts load from this same server.",
  "Заметка и её файлы хранятся до выбранного срока, одноразовая — до первого прочтения. Потом они удаляются с сервера.":
    "A note and its files are kept until the chosen expiry, a one-time note until the first reading. Then they are deleted from the server.",
  "Сообщения канала живут минуту, файлы — 5 минут или до скачивания. Канал удаляется через 5 минут бездействия.":
    "Channel messages live for a minute, files for 5 minutes or until downloaded. A channel is deleted after 5 minutes of inactivity.",
  "IP-адрес сервер видит при каждом запросе. Для лимитов и заморозки паролей адрес хранится в Redis не дольше получаса. В журнал запросов он попадает без кодов заметок и каналов.":
    "The server sees your IP address with every request. For rate limits and password freezes the address is kept in Redis for at most half an hour. It goes into the request log without note and channel codes.",
  "В браузере хранятся тема, язык и данные открытых каналов: ключ шифрования и токен участника.":
    "Your browser stores the theme, the language and data of open channels: the encryption key and the participant token.",
  "Частые вопросы": "Frequently asked questions",
  "Нужна ли регистрация?": "Do I need to sign up?",
  "Нет.": "No.",
  "Сколько хранится заметка?": "How long is a note kept?",
  "Сколько выберете: от 10 минут до недели или бессрочно. Одноразовая удаляется после первого прочтения.":
    "As long as you choose: from 10 minutes to a week, or forever. A one-time note is deleted after the first reading.",
  "Какие файлы можно прикрепить?": "What files can I attach?",
  "Любые, до 10 штук по 50 МБ.": "Any, up to 10 files of 50 MB each.",
  "Что если забыть пароль?": "What if I forget the password?",
  "Заметку не открыть: пароль не хранится, а без него текст не расшифровать.":
    "The note cannot be opened: the password is not stored, and without it the text cannot be decrypted.",
  "Почему ввод пароля заморозился?": "Why is password input frozen?",
  "Слишком много неверных попыток. Через минуту (или 15) можно снова.":
    "Too many wrong attempts. You can try again in a minute (or 15).",
  "Сколько устройств можно подключить к каналу?": "How many devices can join a channel?",
  "Два: отправитель и получатель. Роли можно поменять.": "Two: the sender and the receiver. The roles can be swapped.",
  "Почему канал закрылся?": "Why did the channel close?",
  "В нём 5 минут ничего не отправляли. Откройте новый.": "Nothing was sent in it for 5 minutes. Open a new one.",
  "Что значат фигуры?": "What do the shapes mean?",
  "Это отпечаток ключей, которыми шифруется канал. Фигуры видны вверху канала: сравните их на обоих устройствах. Если совпадают, сообщения читаете только вы. Если различаются, кто-то встал посередине: ничего не отправляйте и откройте новый канал.":
    "They are a fingerprint of the keys that encrypt the channel. The shapes are shown at the top of the channel: compare them on both devices. If they match, only you can read the messages. If they differ, someone is in the middle: send nothing and open a new channel.",
  "Видит ли сервер мои данные?": "Can the server see my data?",
  "Сообщения и файлы в канале не видит: ключ есть только у двух устройств. Заметку без пароля сервер хранит как есть, а заметку с паролем хранит зашифрованной, но видит её в момент сохранения и открытия.":
    "It cannot see channel messages and files: only the two devices have the key. A note without a password is stored as is; a note with a password is stored encrypted, but the server sees it when it is saved and opened.",
  "Сколько выберете: от 10 минут до недели. Одноразовая удаляется после первого прочтения.":
    "As long as you choose: from 10 minutes to a week. A one-time note is deleted after the first reading.",
  "Сколько выберете: от 10 минут до дня. Одноразовая удаляется после первого прочтения.":
    "As long as you choose: from 10 minutes to a day. A one-time note is deleted after the first reading.",

  // жалобы
  "Как пожаловаться на заметку или канал?": "How do I report a note or a channel?",
  "Нажмите «Пожаловаться» внизу страницы заметки или канала: откроется письмо с её ссылкой. Или напишите на":
    "Click “Report abuse” at the bottom of the note or channel page: an email with its link will open. Or write to",
  ". Удаляем то, что нарушает закон или раздаёт вредоносные файлы.":
    ". We delete anything that breaks the law or spreads malicious files.",
  "Пожаловаться": "Report abuse",
  "Жалоба на CopyPaste": "Abuse report: CopyPaste",
  "Ссылка: {link}": "Link: {link}",
  "Ссылка на заметку или канал:": "Link to the note or channel:",
  "Что не так:": "What is wrong:",
};

if (typeof module !== "undefined") {
  module.exports = { EN_MESSAGES };
}
