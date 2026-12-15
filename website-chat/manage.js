const $ = id => document.getElementById(id);
let token;
let sites = [];
const status = $('status');

async function api(path, method = 'GET', body) {
  const response = await fetch('/v1/sites' + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

function showSite() {
  const site = sites.find(item => item.id === $('site').value);
  $('origin').value = site?.origin || '';
  $('chat-ids').value = site?.chatIds.join('\n') || '';
  $('snippet').value = site?.snippet || '';
  $('install').hidden = !site?.snippet;
}

function render(selected = '') {
  $('site').replaceChildren(
    new Option('Добавить сайт', ''),
    ...sites.map(site => new Option(site.origin, site.id)),
  );
  $('site').value = selected;
  showSite();
}

$('access').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  token = $('token').value.trim();
  status.textContent = '';
  try {
    sites = await api('');
    $('token').value = '';
    $('login').hidden = true;
    $('dashboard').hidden = false;
    render(sites[0]?.id);
  } catch (error) {
    token = undefined;
    status.textContent = error.message === '401' ? 'Проверьте ключ владельца.' : 'Сервис временно недоступен.';
  } finally {
    button.disabled = false;
  }
});

$('site').addEventListener('change', () => {
  status.textContent = '';
  showSite();
});

$('settings').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  button.disabled = $('site').disabled = true;
  const id = $('site').value;
  status.textContent = '';
  try {
    const saved = await api(id ? '/' + id : '', id ? 'PUT' : 'POST', {
      origin: $('origin').value.trim(),
      chatIds: $('chat-ids').value,
    });
    sites = [...sites.filter(site => site.id !== saved.id), saved];
    render(saved.id);
    status.textContent = 'Настройки сохранены.';
  } catch (error) {
    status.textContent = error.message === '400'
      ? 'Проверьте адрес HTTPS и список Chat ID.'
      : 'Сохранение не удалось. Попробуйте ещё раз.';
  } finally {
    button.disabled = $('site').disabled = false;
  }
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('snippet').value);
    status.textContent = 'Код скопирован.';
  } catch {
    $('snippet').select();
    status.textContent = 'Скопируйте выделенный код.';
  }
});
