# Виджет «Написать нам»

Посетитель пишет в окне в правом нижнем углу сайта. Виджет показывает отправленные сообщения до обновления страницы. Шлюз принимает каждое обращение для всех настроенных получателей и доставляет его в системный чат Люси. В этой версии виджет принимает обращения. Ответы сотрудника в браузер пока не возвращаются.

## Настройки получателей

Получатель открывает **Люси → Настройки → Устройства и подключения → Это устройство** и копирует ID под надписью **Polifon P2P Node**. Владелец сайта указывает все нужные ID через запятую в `LUCY_CHAT_IDS`. Повторяющиеся ID обрабатываются один раз.

```dotenv
LUCY_SITE_ORIGIN=https://example.com
LUCY_GATEWAY_URL=https://your-lucy-gateway.example/signal
LUCY_API_KEY=YOUR_DEVELOPER_JWT
LUCY_CHAT_IDS=FIRST_CHAT_ID,SECOND_CHAT_ID
```

JWT и список получателей хранятся в закрытых настройках сайта. Посетитель отправляет только текст. Поле получателя задаёт интеграция.

## Подключение

1. Разместите `widget.js` среди публичных файлов сайта.
2. Добавьте на страницу виджет. Атрибут `endpoint` указывает путь на том же домене.

```html
<lucy-website-chat endpoint="/api/lucy-chat"></lucy-website-chat>
<script type="module" src="/widget.js"></script>
```

3. Подключите `relay.mjs` к этому пути. Например, для Next.js App Router поместите `relay.mjs` в `lib/lucy-chat-relay.mjs`, скопируйте `attachments.mjs` в тот же каталог и добавьте `app/api/lucy-chat/route.js`.

```js
import { createWebsiteChatRelay } from "@/lib/lucy-chat-relay.mjs";

export const runtime = "nodejs";

export const POST = createWebsiteChatRelay({
  siteOrigin: process.env.LUCY_SITE_ORIGIN,
  gatewayUrl: process.env.LUCY_GATEWAY_URL,
  apiKey: process.env.LUCY_API_KEY,
  chatIds: (process.env.LUCY_CHAT_IDS || "").split(","),
});
```

Адаптер передаёт сообщение в существующий шлюз командой `POST /api/otp` с `type: "status"`. Если шлюз принял сообщение только для части получателей, ответ содержит `partial: true`, а виджет сообщает, что обращение принято. Лимит адаптера — 20 обращений в минуту на экземпляр сайта. Для нескольких экземпляров общий лимит можно настроить на входном прокси.

## Язык виджета

Виджет поддерживает русский и английский. Он берёт язык из `<html lang="ru">` или `<html lang="en">` и обновляется при переключении языка страницы. Чтобы задать язык только для виджета, укажите, например, `<lucy-website-chat lang="en">`. Для региональных вариантов вроде `en-US` используется английский. Если язык отсутствует или не поддерживается, используется русский.

## Прикрепление файлов

Виджет принимает один файл на обращение. Поддерживаются PNG, JPEG, WebP и PDF до 5 МБ. Можно отправить файл с текстом или отдельно. В Люси приходит имя файла и ссылка, действующая 24 часа. Ссылка доступна тому, у кого она есть.

Чтобы включить скрепку, добавьте атрибут `attachments`. Положите `attachments.mjs` рядом с `relay.mjs`. Создайте хранилище в закрытом каталоге с постоянным диском и передайте его в существующий обработчик.

```html
<lucy-website-chat endpoint="/api/lucy-chat" attachments></lucy-website-chat>
```

```js
import { createAttachmentStore } from "@/lib/attachments.mjs";

// Тот же адрес /api/lucy-chat обслуживает POST формы и GET файла.
const attachments = createAttachmentStore(process.env.LUCY_ATTACHMENT_DIR);
export const GET = attachments.download;

// Добавьте attachments в параметры существующего createWebsiteChatRelay.
```

Задайте `LUCY_ATTACHMENT_DIR`, например `/var/lib/lucy-chat/attachments`. Каталог должен быть доступен всем экземплярам приложения, которые принимают запросы для этого пути. Разрешите на прокси запросы чуть больше 5 МБ для заголовков формы. Хранилище отклоняет скачивание по истечении срока и удаляет просроченные файлы при следующей загрузке или при обращении по старой ссылке.

## Демо

Запустите `python3 -m http.server 3000 --directory website-chat` из корня репозитория и откройте `/demo.html`. В демо отправка имитируется, сообщения остаются в окне.

## Сервис с одной строкой подключения

В хостируемом режиме администратор FreeOTP запускает сервис один раз. Владелец сайта открывает **«Мои сайты»**, входит с ключом владельца, добавляет HTTPS-адрес сайта и Chat ID получателей. После сохранения он копирует код для вставки перед `</body>`. На сайте требуется только эта строка. Изменения получателей применяются после сохранения в кабинете. Код вставки сохраняется прежним.

```html
<script async src="https://chat.example.com/embed.js" data-lucy-site="SITE_ID"></script>
```

Сервис принимает отправку виджета с адреса, записанного в настройках. Укажите точное начало адреса с протоколом и доменом, например `https://www.example.com`. В коде вставки есть только публичный ID. Токен шлюза, список Chat ID и файлы хранятся на стороне сервиса. Если сайт использует CSP, разрешите домен сервиса для загрузки скриптов и запросов виджета и настройте политику стилей для виджета.

### Запуск у администратора FreeOTP

Для каждого владельца создайте отдельный случайный ключ. Передайте владельцу сам ключ, а в настройках сервиса сохраните его SHA‑256. Имя в JSON должно оставаться тем же при замене ключа, чтобы владелец сохранил доступ к своим сайтам.

```bash
node -e 'const {randomBytes, createHash} = require("node:crypto"); const token = randomBytes(32).toString("base64url"); console.log(token); console.log(createHash("sha256").update(token).digest("hex"))'
```

Файл окружения сервиса:

```dotenv
LUCY_CHAT_PUBLIC_ORIGIN=https://chat.example.com
LUCY_CHAT_OWNER_HASHES={"customer-1":"REPLACE_WITH_OWNER_KEY_SHA256"}
LUCY_GATEWAY_URL=https://your-lucy-gateway.example/signal
LUCY_API_KEY=YOUR_DEVELOPER_JWT
```

Запуск Docker из корня FreeOTP:

```bash
docker build -f website-chat/Dockerfile -t lucy-website-chat .
docker run -d --name lucy-website-chat --restart unless-stopped \
  --env-file website-chat.env -p 127.0.0.1:3000:3000 \
  -v lucy-website-chat-data:/data lucy-website-chat
```

Направьте HTTPS-домен из `LUCY_CHAT_PUBLIC_ORIGIN` на локальный порт 3000. На прокси задайте лимит тела чуть больше 5 МБ для вложений. Сервис рассчитан на один экземпляр с постоянным томом. Кабинет «Мои сайты» открывается на корневой странице HTTPS-домена. Для запуска без Docker используйте Node.js 22, те же переменные окружения, отдельный каталог `LUCY_CHAT_DATA_DIR` и команду `node website-chat/hosted.mjs`.
