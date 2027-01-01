const translations = {
  ru: {
    launch: 'Написать нам',
    heading: 'Поддержка сайта',
    close: 'Закрыть чат',
    history: 'Отправленные сообщения',
    greeting: 'Здравствуйте! Чем можем помочь?',
    remove: 'Убрать файл',
    attach: 'Прикрепить файл',
    fileHint: 'Скриншот или PDF до 5 МБ',
    message: 'Ваше сообщение',
    placeholder: 'Напишите сообщение…',
    send: 'Отправить',
    invalidFile: 'Выберите PNG, JPEG, WebP или PDF до 5 МБ.',
    sending: 'Отправляем…',
    rateLimit: 'Слишком много сообщений. Попробуйте через минуту.',
    accepted: 'Сообщение принято.',
    failed: 'Отправка не удалась. Попробуйте ещё раз.',
  },
  en: {
    launch: 'Contact us',
    heading: 'Website support',
    close: 'Close chat',
    history: 'Sent messages',
    greeting: 'Hi! How can we help?',
    remove: 'Remove attachment',
    attach: 'Attach a file',
    fileHint: 'Screenshot or PDF up to 5 MB',
    message: 'Your message',
    placeholder: 'Write a message…',
    send: 'Send',
    invalidFile: 'Choose a PNG, JPEG, WebP, or PDF up to 5 MB.',
    sending: 'Sending…',
    rateLimit: 'Too many messages. Try again in a minute.',
    accepted: 'Message received.',
    failed: 'Could not send your message. Please try again.',
  },
};

class LucyWebsiteChat extends HTMLElement {
  static observedAttributes = ['lang', 'logo', 'site-name'];
  #statusKey = '';
  #languageObserver;

  get language() {
    const tag = this.getAttribute('lang') || document.documentElement.lang;
    return /^en(?:-|$)/i.test(tag) ? 'en' : 'ru';
  }

  #translate() {
    const root = this.shadowRoot;
    if (!root) return;
    const strings = translations[this.language];
    for (const element of root.querySelectorAll('[data-text]')) {
      element.textContent = strings[element.dataset.text];
    }
    for (const attribute of ['aria-label', 'title', 'placeholder']) {
      const field = 'data-' + attribute;
      for (const element of root.querySelectorAll('[' + field + ']')) {
        element.setAttribute(attribute, strings[element.getAttribute(field)]);
      }
    }
    const siteName = this.getAttribute('site-name')?.trim().slice(0, 100);
    if (siteName) root.querySelector('#heading').textContent = siteName;
    root.querySelector('.status').textContent = strings[this.#statusKey] || '';
    for (const element of root.querySelectorAll('section, .launcher')) {
      element.lang = this.language;
    }
  }

  #updateLogo() {
    const brand = this.shadowRoot?.querySelector('.brand');
    if (!brand) return;
    brand.querySelector('img')?.remove();
    const fallback = brand.querySelector('.bubble-icon');
    fallback.hidden = false;

    const value = this.getAttribute('logo')?.trim();
    if (!value) return;
    let url;
    try {
      url = new URL(value, document.baseURI);
    } catch {
      return;
    }
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
        url.username || url.password) return;

    const image = document.createElement('img');
    image.className = 'brand-logo';
    image.alt = '';
    image.hidden = true;
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('load', () => {
      if (image.parentNode !== brand) return;
      fallback.hidden = true;
      image.hidden = false;
    }, { once: true });
    image.addEventListener('error', () => image.remove(), { once: true });
    brand.append(image);
    image.src = url.href;
  }

  attributeChangedCallback(name) {
    if (name === 'logo') this.#updateLogo();
    else this.#translate();
  }

  disconnectedCallback() {
    this.#languageObserver?.disconnect();
  }

  connectedCallback() {
    this.#languageObserver ??= new MutationObserver(() => this.#translate());
    this.#languageObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['lang'],
    });
    this.#translate();
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { --chat-gap: 24px; position: fixed;
          right: max(var(--chat-gap), env(safe-area-inset-right));
          bottom: max(var(--chat-gap), env(safe-area-inset-bottom)); z-index: 1000;
          font: 15px/1.45 system-ui, sans-serif; color: #20233b; }
        *, *::before, *::after { box-sizing: border-box; }
        button { border: 0; font: inherit; cursor: pointer; }
        button:focus-visible, textarea:focus-visible { outline: 2px solid #6a52ea;
          outline-offset: 3px; }
        .launcher { display: flex; align-items: center; gap: 10px; height: 54px;
          border-radius: 27px; padding: 0 20px; font-weight: 680;
          color: white; background: #4431b8; box-shadow: 0 8px 26px #362b8a52; }
        .launcher:hover, .send:hover { background: #3927a1; }
        .bubble-icon { position: relative; display: inline-block; flex: none;
          width: 18px; height: 14px; border: 1.6px solid currentColor; border-radius: 5px; }
        .bubble-icon::after { content: ''; position: absolute; bottom: -4px; left: 3px;
          width: 5px; height: 5px; border-left: 1.6px solid currentColor;
          transform: skewY(-38deg); }
        section { background: #fff; position: absolute; right: 0; bottom: 0;
          display: flex; flex-direction: column;
          width: min(366px, calc(100vw - max(var(--chat-gap), env(safe-area-inset-left)) - max(var(--chat-gap), env(safe-area-inset-right))));
          height: calc(100vh - 2 * var(--chat-gap));
          height: calc(100dvh - max(var(--chat-gap), env(safe-area-inset-top)) - max(var(--chat-gap), env(safe-area-inset-bottom)));
          overflow: hidden;
          border: 1px solid #e8e5f4; border-radius: 24px;
          box-shadow: 0 18px 70px #29204b36, 0 3px 12px #29204b13; }
        section[hidden], .launcher[hidden] { display: none; }
        header { padding: 16px; background: #241a51; color: white;
          display: flex; flex: none; align-items: center; gap: 12px; }
        .brand { display: grid; width: 40px; height: 40px; flex: none;
          place-items: center; border-radius: 13px; color: #e4dfff;
          background: #ffffff19; }
        .brand [hidden] { display: none; }
        .brand-logo { display: block; width: 100%; height: 100%; min-width: 0;
          min-height: 0; object-fit: contain; border-radius: inherit; }
        h2 { font-size: 15px; font-weight: 700; margin: 0; letter-spacing: -.01em; overflow-wrap: anywhere; min-width: 0; }
        .close { margin-left: auto; flex: none; width: 34px; height: 34px; border-radius: 10px;
          color: white; background: #ffffff16; font-size: 22px; line-height: 1; }
        .close:hover { background: #ffffff30; }
        .thread { display: flex; flex-direction: column; gap: 10px;
          flex: 1 1 auto; min-height: 0; overflow: auto; padding: 16px; background: #f7f6fc; }
        .message { width: fit-content; max-width: 90%; margin: 0; padding: 9px 12px;
          border: 1px solid #ebe8f6; border-radius: 14px 14px 14px 5px;
          background: white; overflow-wrap: anywhere; white-space: pre-wrap; }
        .message.sent { align-self: flex-end; color: #302270; background: #ece7ff;
          border-color: #e4dcff; border-radius: 14px 14px 5px 14px; }
        form { flex: none; padding: 12px; background: white; }
        .composer { display: flex; align-items: flex-end; gap: 8px; }
        textarea { flex: 1; min-width: 0; min-height: 44px; max-height: 100px;
          padding: 10px 12px; border: 1px solid #dfdaee; border-radius: 13px;
          font: inherit; color: #20233b; resize: vertical; }
        textarea::placeholder { color: #696780; }
        .attach { flex: none; width: 36px; height: 44px; border-radius: 12px;
          color: #4431b8; background: #f0ecff; font-size: 19px; }
        .file-chip { display: flex; align-items: center; gap: 8px; margin-bottom: 8px;
          padding: 5px 8px; border-radius: 9px; color: #302270; background: #ece7ff; }
        .file-chip[hidden], .attach[hidden] { display: none; }
        .file-chip span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis;
          white-space: nowrap; font-size: 13px; }
        .file-chip button { flex: none; color: #302270; background: transparent; }
        .send { display: grid; flex: none; place-items: center; width: 44px;
          height: 44px; border-radius: 13px; color: white; background: #4431b8;
          font-size: 23px; line-height: 1; }
        .send:disabled { opacity: .65; cursor: wait; }
        .status { font-size: 12px; margin: 7px 2px 0; color: #51496a; }
        .status:empty { margin: 0; }
        @media (max-width: 480px) {
          :host { --chat-gap: 16px; }
          textarea { font-size: 16px; }
        }
        @media (prefers-color-scheme: dark) {
          section, form { background: #1c1930; color: #f4efff; border-color: #3a3456; }
          .thread { background: #151328; }
          .message, textarea { color: #f4efff; background: #29233d; border-color: #443a60; }
          textarea::placeholder, .status { color: #c9c1db; }
        }
      </style>
      <button class="launcher" type="button" aria-controls="chat" aria-expanded="false">
        <span class="bubble-icon" aria-hidden="true"></span><span data-text="launch"></span>
      </button>
      <section id="chat" aria-labelledby="heading" hidden>
        <header>
          <span class="brand" aria-hidden="true"><span class="bubble-icon"></span></span>
          <h2 id="heading" data-text="heading"></h2>
          <button class="close" type="button" data-aria-label="close">×</button>
        </header>
        <div class="thread" role="log" data-aria-label="history">
          <p class="message" data-text="greeting"></p>
        </div>
        <form>
          <div class="file-chip" hidden>
            <span></span><button type="button" data-aria-label="remove">×</button>
          </div>
          <div class="composer">
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" hidden>
            <button type="button" class="attach" data-aria-label="attach"
              data-title="fileHint" hidden>📎</button>
            <textarea data-aria-label="message" data-placeholder="placeholder"
              rows="1" required maxlength="2000"></textarea>
            <button class="send" type="submit" data-aria-label="send">↑</button>
          </div>
          <p class="status" role="status"></p>
        </form>
      </section>
    `;
    this.#translate();
    this.#updateLogo();
    const toggle = root.querySelector('button');
    const panel = root.querySelector('section');
    const form = root.querySelector('form');
    const input = root.querySelector('textarea');
    const send = form.querySelector('.send');
    const setStatus = key => {
      this.#statusKey = key;
      root.querySelector('.status').textContent = translations[this.language][key] || '';
    };
    const thread = root.querySelector('.thread');
    const attach = root.querySelector('.attach');
    const picker = root.querySelector('input[type="file"]');
    const chip = root.querySelector('.file-chip');
    const remove = chip.querySelector('button');
    let attachment;
    attach.hidden = !this.hasAttribute('attachments');
    const updateAttachment = file => {
      attachment = file;
      chip.hidden = !file;
      chip.querySelector('span').textContent = file?.name || '';
      input.required = !file;
      if (!file) picker.value = '';
    };
    attach.addEventListener('click', () => picker.click());
    remove.addEventListener('click', () => {
      updateAttachment(null);
      attach.focus();
    });
    picker.addEventListener('change', () => {
      const file = picker.files[0];
      if (!file) return;
      if (!/\.(png|jpe?g|webp|pdf)$/i.test(file.name) || file.size === 0 || file.size > 5 * 1024 * 1024) {
        updateAttachment(null);
        setStatus('invalidFile');
        return;
      }
      updateAttachment(file);
      setStatus('');
    });


    const setOpen = open => {
      panel.hidden = !open;
      toggle.hidden = open;
      toggle.setAttribute('aria-expanded', String(open));
      (open ? input : toggle).focus();
    };
    toggle.addEventListener('click', () => setOpen(panel.hidden));
    root.querySelector('.close').addEventListener('click', () => setOpen(false));
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) setOpen(false);
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const message = input.value.trim();
      const file = attachment;
      if ((!message && !file) || send.disabled) return;
      send.disabled = attach.disabled = remove.disabled = true;
      setStatus('sending');
      try {
        const site = this.getAttribute('site');
        const hosted = /^[a-f0-9]{32}$/.test(site || '');
        let endpoint;
        if (hosted) {
          const api = new URL(this.getAttribute('api') || import.meta.url);
          const local = ['localhost', '127.0.0.1'].includes(api.hostname);
          if ((api.protocol !== 'https:' && !(local && api.protocol === 'http:')) ||
              api.username || api.password) throw new Error('Invalid chat API');
          endpoint = new URL(`/v1/widgets/${site}/messages`, api.origin);
        } else {
          endpoint = new URL(this.getAttribute('endpoint') || '/api/lucy-chat', location.origin);
          if (endpoint.origin !== location.origin) throw new Error('Invalid endpoint');
        }
        const options = { method: 'POST', redirect: 'error', credentials: hosted ? 'omit' : 'same-origin' };
        const peers = this.getAttribute('peers')?.trim();
        if (file) {
          options.body = new FormData();
          options.body.set('message', message);
          if (peers) options.body.set('peers', peers);
          options.body.set('lang', this.language);
          options.body.set('attachment', file);
        } else {
          options.headers = { 'Content-Type': 'application/json' };
          options.body = JSON.stringify({ message, peers: peers || undefined });
        }
        const response = await fetch(endpoint, options);
        if (response.status === 429) {
          setStatus('rateLimit');
          return;
        }
        if (!response.ok || !(await response.json()).ok) throw new Error('Delivery failed');
        const bubble = document.createElement('p');
        bubble.className = 'message sent';
        bubble.textContent = [message, file ? `📎 ${file.name}` : ''].filter(Boolean).join('\n');
        thread.append(bubble);
        thread.scrollTop = thread.scrollHeight;
        if (input.value.trim() === message) input.value = '';
        if (file) updateAttachment(null);
        setStatus('accepted');
      } catch {
        setStatus('failed');
      } finally {
        send.disabled = attach.disabled = remove.disabled = false;
      }
    });
  }
}

if (!customElements.get('lucy-website-chat')) {
  customElements.define('lucy-website-chat', LucyWebsiteChat);
}
