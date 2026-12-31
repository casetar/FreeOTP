import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { createAttachmentStore } from './attachments.mjs';
import { createWebsiteChatRelay } from './relay.mjs';
import { createSiteOnboarding } from './onboarding.mjs';

const embedUrl = 'https://cdn.jsdelivr.net/gh/casetar/FreeOTP@main/website-chat/embed.js';
const publicOrigin = new URL(process.env.LUCY_CHAT_PUBLIC_ORIGIN).origin;
const directory = resolve(process.env.LUCY_CHAT_DATA_DIR || './lucy-chat-data');
const settingsPath = resolve(directory, 'sites');
const gatewayUrl = new URL(process.env.LUCY_GATEWAY_URL);
const apiKey = process.env.LUCY_API_KEY;
const owners = new Map(Object.entries(JSON.parse(process.env.LUCY_CHAT_OWNER_HASHES || '{}')));
if (!apiKey?.trim() || gatewayUrl.protocol !== 'https:' ||
    !['https:', 'http:'].includes(new URL(publicOrigin).protocol) ||
    (!owners.size && !process.env.LUCY_WEBSITE_JWT_SECRET) || [...owners].some(([name, hash]) => !name || !/^[a-f0-9]{64}$/.test(hash))) {
  throw new Error('Configure the public origin, HTTPS gateway, API key and owner token hashes');
}
if (publicOrigin.startsWith('http:') && !['localhost', '127.0.0.1'].includes(new URL(publicOrigin).hostname)) {
  throw new Error('The public service requires HTTPS outside local development');
}

function ownerFrom(request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!token) return null;
  const hash = createHash('sha256').update(token).digest('hex');
  for (const [owner, configured] of owners) {
    if (configured === hash) return owner;
  }
  for (const { settings } of sites.values()) {
    if (settings.ownerHash === hash) return settings.owner;
  }
  return null;
}

function validation(data) {
  if (typeof data?.chatIds !== 'string' || typeof data?.origin !== 'string') return null;
  const chatIds = [...new Set(data.chatIds.split(/[\s,]+/).filter(Boolean))];
  const origin = new URL(data.origin);
  const local = ['localhost', '127.0.0.1'].includes(origin.hostname);
  if (!chatIds.length || chatIds.some(id => !/^[A-Za-z0-9._:-]{1,128}$/.test(id)) ||
      origin.pathname !== '/' || origin.search || origin.hash ||
      origin.username || origin.password || (origin.protocol !== 'https:' && !(local && origin.protocol === 'http:'))) {
    return null;
  }
  return { origin: origin.origin, chatIds };
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  if (!request.body) return null;
  const reader = request.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

const sites = new Map();
function makeSite(settings) {
  const attachments = createAttachmentStore(resolve(directory, 'attachments', settings.id));
  const relay = createWebsiteChatRelay({
    siteOrigin: settings.origin,
    gatewayUrl,
    apiKey,
    chatIds: settings.chatIds,
    attachments,
    downloadOrigin: publicOrigin,
  });
  return { settings, attachments, relay };
}

await mkdir(settingsPath, { recursive: true, mode: 0o700 });
for (const file of await readdir(settingsPath)) {
  if (!/^[a-f0-9]{32}\.json$/.test(file)) continue;
  const settings = JSON.parse(await readFile(resolve(settingsPath, file), 'utf8'));
  if (settings.id !== file.slice(0, -5)) throw new Error('Invalid saved widget identifier');
  sites.set(settings.id, makeSite(settings));
}

async function saveSite(settings) {
  const site = makeSite(settings);
  const temp = resolve(settingsPath, settings.id + '.' + randomBytes(8).toString('hex') + '.tmp');
  await writeFile(temp, JSON.stringify(settings), { flag: 'wx', mode: 0o600 });
  await rename(temp, resolve(settingsPath, settings.id + '.json'));
  sites.set(settings.id, site);
}


function visibleSite({ id, origin, chatIds, features }) {
  return {
    id, origin, chatIds,
    snippet: !features || features.includes("chat")
      ? `<script async src="${embedUrl}" data-lucy-site="${id}" data-lucy-api="${publicOrigin}"></script>` : null,
  };
}

const onboarding = await createSiteOnboarding({
  directory: resolve(directory, 'pending-sites'),
  signingKey: process.env.LUCY_WEBSITE_JWT_SECRET,
  findSite: id => sites.get(id)?.settings,
  findOrigin: origin => [...sites.values()].some(site => site.settings.origin === origin),
  saveSite,
  readJson,
  visibleSite: settings => ({ ...visibleSite(settings), gateway_url: gatewayUrl.href.replace(/\/$/, "") }),
});


const staticFiles = new Map(await Promise.all([
  ['/', 'manage.html', 'text/html; charset=utf-8'],
  ['/manage.js', 'manage.js', 'text/javascript; charset=utf-8'],
  ['/embed.js', 'embed.js', 'text/javascript; charset=utf-8'],
  ['/widget.js', 'widget.js', 'text/javascript; charset=utf-8'],
].map(async ([route, file, type]) =>
  [route, { body: await readFile(new URL(file, import.meta.url)), type }],
)));

function error(status, code) {
  return Response.json({ error: code }, { status });
}

async function route(request) {
  const url = new URL(request.url);
  const onboardingRoute = url.pathname.match(/^\/v1\/onboarding\/(start|verify)$/);
  if (onboardingRoute) return onboarding(request, onboardingRoute[1]);
  const fixed = staticFiles.get(url.pathname);
  if (fixed && request.method === 'GET') {
    const headers = { 'Content-Type': fixed.type };
    if (['/embed.js', '/widget.js'].includes(url.pathname)) headers['Access-Control-Allow-Origin'] = '*';
    if (url.pathname === '/') {
      headers['Content-Security-Policy'] = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    }
    return new Response(fixed.body, { headers });
  }

  const publicRoute = url.pathname.match(/^\/v1\/widgets\/([a-f0-9]{32})\/messages$/);
  if (publicRoute) {
    const site = sites.get(publicRoute[1]);
    if (!site || (!owners.has(site.settings.owner) && !site.settings.ownerHash) ||
        (site.settings.features && !site.settings.features.includes('chat'))) {
      return error(404, 'not_found');
    }
    if (request.method === 'GET') return site.attachments.download(request);
    if (request.headers.get('origin') !== site.settings.origin) return error(403, 'invalid_origin');

    const response = request.method === 'OPTIONS'
      ? new Response(null, { status: 204, headers: {
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
      } })
      : await site.relay(request);
    response.headers.set('Access-Control-Allow-Origin', site.settings.origin);
    response.headers.set('Vary', 'Origin');
    return response;
  }

  const management = url.pathname.match(/^\/v1\/sites(?:\/([a-f0-9]{32}))?$/);
  if (!management) return error(404, 'not_found');
  const owner = ownerFrom(request);
  if (!owner) return error(401, 'invalid_owner_token');

  const id = management[1];
  if (!id && request.method === 'GET') {
    return Response.json([...sites.values()]
      .map(site => site.settings)
      .filter(site => site.owner === owner)
      .map(visibleSite));
  }

  if ((!id && request.method === 'POST') || (id && request.method === 'PUT')) {
    const previous = sites.get(id)?.settings;
    if (id && previous?.owner !== owner) return error(404, 'not_found');
    if (!id && !owners.has(owner)) return error(403, 'domain_verification_required');
    let config;
    try {
      config = validation(await readJson(request));
    } catch {
      return error(400, 'invalid_settings');
    }
    if (!config || (previous?.ownerHash && previous.origin !== config.origin)) {
      return error(400, 'invalid_settings');
    }
    const settings = { ...previous, id: id || randomBytes(16).toString('hex'), owner, ...config };
    await saveSite(settings);
    return Response.json(visibleSite(settings), { status: id ? 200 : 201 });
  }
  return error(405, 'method_not_allowed');
}

const server = createServer({ requestTimeout: 45_000 }, async (req, res) => {
  try {
    const init = { method: req.method, headers: req.headers };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      init.body = Readable.toWeb(req);
      init.duplex = 'half';
    }
    const request = new Request(publicOrigin + req.url, init);
    const result = await route(request);
    const headers = new Headers(result.headers);
    if (!headers.has('cache-control')) headers.set('Cache-Control', 'no-store');
    headers.set('X-Content-Type-Options', 'nosniff');
    res.writeHead(result.status, Object.fromEntries(headers));
    if (result.body) await pipeline(Readable.fromWeb(result.body), res);
    else res.end();
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  } finally {
    req.resume();
  }
});

server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1');
