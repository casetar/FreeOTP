# 🆓 Lucy FreeOTP Gateway

**Absolutely free decentralized gateway for sending OTP codes and system notifications to your clients.**
Forget about expensive SMS services. The **Lucy** network uses P2P routing (Mesh) for instant delivery of authorization codes directly to users' phones.

---

## 🌟 How it works?
Instead of paying telecom operators for every SMS, you send messages through our decentralized network.
1. **P2P Architecture:** Messages are delivered through a network of distributed supernodes.
2. **Instant:** Direct WebSocket connections ensure delivery in milliseconds.
3. **Secure:** Codes arrive in an encrypted chat from the official system bot (preventing phishing).
4. **Unblockable:** If the internet is down, nodes can communicate via local Mesh protocols (Wi-Fi, Bluetooth).

---

## Sign in with Polifon by QR

Show a fresh QR code under **Sign in with Polifon** on your website. In the Polifon app, tap **Invite → Sign in to a website** and point the camera at the QR code. The same browser tab opens the account after scanning.

[QR sign-in integration](https://github.com/casetar/lusy/blob/main/otp_gateway/QR_LOGIN.md)

### Lucy bot integration spec

- Add a **Scan sign-in QR** button and a `/scan` command to the official Lucy chat. Both open the existing website sign-in scanner locally. Scanning submits the sign-in automatically.
- Add a per-site **Require a code after scanning** switch in the bot for verified site owners. When enabled, Lucy displays the code in its chat and the site asks the user to enter it. The setting is off by default.
- The scanner is implemented in the app. The bot button, command, and optional code are specified for the next implementation stage.

[Full bot specification](https://github.com/casetar/lusy/blob/main/otp_gateway/README.md#тз-для-бота-люси)

## Connect a site from the Polifon bot

Tell the Lucy bot which domain and features you want, for example `Привяжи example.com к авторизации, OTP и чату`. Verify the DNS TXT record it gives you, then send `Проверь домен`. Polifon shows the selected API credentials and widget snippet in a private dialog. [Install the generated widget code](website-chat/README.md#установка)

## Виджет «Написать нам»

Вставьте тег перед `</body>` на страницах сайта, где нужен виджет.

```html
<script async
  src="https://cdn.jsdelivr.net/gh/casetar/FreeOTP@main/website-chat/embed.js"
  data-lucy-site="SITE_ID_ИЗ_ГОТОВОГО_КОДА"
  data-lucy-api="https://support.example.com"
  data-lucy-site-name="Название вашего сайта"
  data-lucy-logo="https://www.example.com/logo.png"
  data-lucy-peers="PEER_ID_1,PEER_ID_2"
  lang="ru"
></script>
```

- `data-lucy-site` и `data-lucy-api` возьмите из готового тега FreeOTP.
- `data-lucy-site-name` и `data-lucy-logo` задают название и логотип вашего сайта в шапке чата.
- `data-lucy-peers` содержит один или несколько разрешённых для сайта Peer ID через запятую. Если это поле пропустить, сообщение получат все зарегистрированные получатели.

[Инструкция по подключению виджета](website-chat/README.md#установка)

## 📱 Step 1. App for Users
For your clients to receive OTP codes, they need to install the Lucy messenger.

👉 **[DOWNLOAD LATEST APK (Android)](https://0i2.ru/downloads/lucy.apk)**

---

## 🔑 Step 2. Get your Access Key (API_KEY)
Use the [Polifon bot onboarding](#connect-a-site-from-the-polifon-bot) for a site-specific key, or request a developer JWT from the Lucy network administrator for manual integration.

Send the JWT in the `api_key` field for both sending and verifying a code.

---


## 🔄 Two Modes of Operation: A Complete OTP Ecosystem

Lucy provides a **full-fledged OTP-as-a-Service** platform. You can use it as a complete zero-code validation service, or just as a transport layer.

### 🌟 Mode 1: Full Auto-Validation (Recommended)
You don't need Redis, databases, or complex logic. Lucy handles everything.
1. **Auto-Generation:** You send a request to Lucy with `type: "otp"` but **without** a `code`.
2. **Delivery & Storage:** Lucy automatically generates a secure 4-digit code, stores it in memory for five minutes, and delivers it to the user.
3. **Validation:** The user enters the code on your website, and you simply call Lucy's `POST /api/verify` endpoint. Lucy checks the code and confirms authorization. Use the same node and API token for both requests. After five incorrect attempts, verification is blocked until the code expires.

### 🚚 Mode 2: Custom Transport (For Advanced Backends)
If you already have a complex authorization system, use Lucy purely as an SMS replacement.
1. **Generation:** Your backend generates the code and stores it in your own database.
2. **Dispatch:** You send the generated code to Lucy.
3. **Delivery:** Lucy delivers it to the user.
4. **Validation:** You validate the user's input against your own database.

## 💻 Step 3. Run your own Node (lucy-node)
For maximum privacy, security, and fault tolerance, you don't send messages to our servers. You send them to **your own node**, which you run on your infrastructure.

Node source code and Docker installation instructions:
👉 [Go to lucy-node repository](https://github.com/casetar/lusy/tree/main/server/lucy-node)

Set `JWT_SECRET` on your node to the signing secret used by your API administrator. For the Docker installer, export it before running the installer. For native systemd, set it in `/opt/lucy-node/.env` and restart the service after updating it.

Quick install on Linux:
```bash
curl -fsSL https://raw.githubusercontent.com/casetar/lusy/main/server/lucy-node/install.sh | bash
```

---

## 🚀 Step 4. Send Notifications (Integration)
Once your `lucy-node` is running, you can send notifications from your backend using a simple HTTP POST request to your node's local port.

You have two ways to send notifications: **OTP Codes** or **Business Statuses**.

### Option A: Send simple OTP Code
Use `type: "otp"`. You only need to pass the code, and the app will format it automatically with a lock icon.

```bash
curl -X POST http://127.0.0.1:7070/api/otp \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "otp",
    "to_peer_id": "CLIENT_APP_ID",
    "code": "1234",
    "api_key": "YOUR_JWT_TOKEN_FROM_BOT"
  }'
```


### ✨ NEW: Auto-Generation & Verification (OTP-as-a-Service)
You don't need a database to store OTP codes! Lucy can generate and verify them for you.

**1. Ask Lucy to generate and send a code:**
Simply omit the `code` parameter. Lucy will generate a random 4-digit code, store it for **5 minutes**, and send it to the user.
```bash
curl -X POST http://127.0.0.1:7070/api/otp \
  -H "Content-Type: application/json" \
  -d '{
    "type": "otp",
    "to_peer_id": "CLIENT_APP_ID",
    "api_key": "YOUR_JWT_TOKEN_FROM_BOT"
  }'
```

**2. Verify the code the user entered:**
When the user enters the code on your app/website, ask Lucy if it's correct.
```bash
curl -X POST http://127.0.0.1:7070/api/verify \
  -H "Content-Type: application/json" \
  -d '{
    "to_peer_id": "CLIENT_APP_ID",
    "code": "5678",
    "api_key": "YOUR_JWT_TOKEN_FROM_BOT"
  }'
```
Lucy will respond with `{"ok": true, "valid": true}` if correct, or `{"valid": false, "reason": "expired/wrong_code"}`.
Codes are automatically deleted from Lucy's memory after 5 minutes or immediately after successful verification to prevent memory leaks.

### Option B: Send a Business Status
Use `type: "status"`. Perfect for order updates, appointment reminders, etc.

```bash
curl -X POST http://127.0.0.1:7070/api/otp \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "status",
    "to_peer_id": "CLIENT_APP_ID",
    "sender_name": "Kedr",
    "text": "Your order #832 is packed and ready!",
    "api_key": "YOUR_JWT_TOKEN_FROM_BOT"
  }'
```

**⚠️ Important Note about IP Address (`127.0.0.1`):**
- Use `127.0.0.1` (localhost) **only** if your backend (website/CRM) is running on the **same server** as `lucy-node`.
- For a backend on a different server, use an HTTPS endpoint for your node so the API token is protected in transit.

**Parameters:**
- `type`: Either `"otp"` or `"status"`.
- `api_key`: The developer JWT issued by the administrator in Step 2.
- `to_peer_id`: The unique identifier of your user in the Lucy network (you can ask clients to provide it during registration).
- `code` / `text`: The content of your message.

### Limits
Automatically issued codes expire after five minutes and allow up to five incorrect verification attempts.

---
*© 2026 Lucy P2P Network. Freedom of communication without servers.*
