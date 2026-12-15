import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_PENDING = 1000;
const TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SITE_ID_PATTERN = /^[a-f0-9]{32}$/;
const PEER_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const resolver = new Resolver({ timeout: 2000, tries: 2 });
const digest = value => createHash('sha256').update(value).digest('hex');

function json(status, data) {
  return Response.json(data, { status });
}

function domainOrigin(value) {
  if (typeof value !== 'string' || value.length > 255) return null;
  try {
    const url = new URL(value.includes('://') ? value : 'https://' + value);
    if (url.protocol !== 'https:' || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$/.test(url.hostname) ||
        url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function issueKey(site, key) {
  const now = Math.floor(Date.now() / 1000);
  const scope = [
    ...(site.features.includes('auth') ? ['qr'] : []),
    ...(site.features.includes('otp') ? ['otp'] : []),
  ];
  if (!scope.length) return null;
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const data = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ iss: 'freeotp-sites', aud: 'lucy-gateway', role: 'website',
      sub: site.id, scope, iat: now, exp: now + 90 * 86400 }),
  ].join('.');
  return data + '.' + createHmac('sha256', key).update(data).digest('base64url');
}

export async function createSiteOnboarding({ directory, signingKey, findSite, findOrigin, saveSite, readJson, visibleSite }) {
  if (!signingKey) return () => json(503, { error: 'onboarding_disabled' });
  if (Buffer.byteLength(signingKey) < 32) throw new Error('LUCY_WEBSITE_JWT_SECRET needs at least 32 bytes');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const pending = new Map();
  const activeOrigins = new Set();

  for (const filename of await readdir(directory)) {
    const id = filename.replace(/\.json$/, '');
    if (filename !== id + '.json' || !SITE_ID_PATTERN.test(id)) continue;
    const record = JSON.parse(await readFile(join(directory, filename), 'utf8'));
    if (record.expiresAt > Date.now()) pending.set(id, record);
    else await unlink(join(directory, filename));
  }

  return async function onboarding(request, action) {
    if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    const data = await readJson(request);
    if (!data) return json(400, { error: 'invalid_request' });

    if (action === 'start') {
      const origin = domainOrigin(data.site);
      const features = Array.isArray(data.features) ? [...new Set(data.features)] : [];
      if (!origin || !features.length || features.some(value => !['auth', 'otp', 'chat'].includes(value)) ||
          typeof data.peer_id !== 'string' || !PEER_ID_PATTERN.test(data.peer_id)) {
        return json(400, { error: 'invalid_site' });
      }
      if (findOrigin(origin)) return json(409, { error: 'site_already_registered' });

      const now = Date.now();
      for (const [id, record] of pending) {
        if (record.expiresAt <= now) {
          pending.delete(id);
          await unlink(join(directory, id + '.json')).catch(error => {
            if (error.code !== 'ENOENT') throw error;
          });
        }
      }
      if (pending.size >= MAX_PENDING) return json(429, { error: 'capacity_exceeded' });

      const id = randomBytes(16).toString('hex');
      const token = randomBytes(32).toString('base64url');
      const challenge = 'polifon-site=' + randomBytes(24).toString('base64url');
      const record = {
        id, origin, features, chatIds: [data.peer_id], challenge,
        owner: 'site:' + id, ownerHash: digest(token), expiresAt: now + TTL_MS,
      };
      pending.set(id, record);
      try {
        await writeFile(join(directory, id + '.json'), JSON.stringify(record), { flag: 'wx', mode: 0o600 });
      } catch (error) {
        pending.delete(id);
        throw error;
      }
      return json(201, {
        site_id: id, owner_token: token,
        txt_name: '_polifon.' + new URL(origin).hostname, txt_value: challenge,
      });
    }

    if (action !== 'verify' || typeof data.site_id !== 'string' ||
        !SITE_ID_PATTERN.test(data.site_id) || typeof data.owner_token !== 'string' ||
        !TOKEN_PATTERN.test(data.owner_token)) return json(400, { error: 'invalid_request' });

    const hash = digest(data.owner_token);
    const existing = findSite(data.site_id);
    if (existing?.ownerHash === hash) {
      return json(200, { ...visibleSite(existing), gateway_token: issueKey(existing, signingKey) });
    }
    const record = pending.get(data.site_id);
    if (!record || record.ownerHash !== hash || record.expiresAt <= Date.now()) return json(404, { error: 'request_expired' });

    let txt;
    try {
      txt = await resolver.resolveTxt('_polifon.' + new URL(record.origin).hostname);
    } catch (error) {
      if (!['ENOTFOUND', 'ENODATA'].includes(error.code)) return json(503, { error: 'dns_unavailable' });
      txt = [];
    }
    if (!txt.some(parts => parts.join('') === record.challenge)) return json(409, { error: 'dns_not_verified' });
    if (activeOrigins.has(record.origin) || findOrigin(record.origin)) return json(409, { error: 'site_already_registered' });

    activeOrigins.add(record.origin);
    try {
      const { challenge, expiresAt, ...site } = record;
      await saveSite(site);
      pending.delete(record.id);
      await unlink(join(directory, record.id + '.json')).catch(() => {});
      return json(200, { ...visibleSite(site), gateway_token: issueKey(site, signingKey) });
    } finally {
      activeOrigins.delete(record.origin);
    }
  };
}
