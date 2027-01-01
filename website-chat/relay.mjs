import { MAX_ATTACHMENT_BYTES, detectAttachment } from './attachments.mjs';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_REQUEST_BYTES = 16384;
const PEER_ID = /^[A-Za-z0-9._:-]{1,128}$/;

async function readSubmission(request, hasAttachment) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(MAX_REQUEST_BYTES + (hasAttachment ? MAX_ATTACHMENT_BYTES : 0));
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, length);
      length += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  const body = bytes.subarray(0, length);
  const fields = hasAttachment ? await new Response(body, {
    headers: { 'Content-Type': request.headers.get('content-type') },
  }).formData() : null;
  const data = fields ? null : JSON.parse(new TextDecoder().decode(body));
  const input = fields ? fields.get('message') : data?.message;
  const peers = fields ? fields.get('peers') : data?.peers;
  const message = typeof input === 'string' ? input.trim() : '';
  const file = fields?.get('attachment');
  if (message.length > MAX_MESSAGE_LENGTH || (!message && !file)) return null;
  if (!file) return { message, peers };
  if (typeof file === 'string' || file.size === 0 || file.size > MAX_ATTACHMENT_BYTES) return null;
  const fileBytes = Buffer.from(await file.arrayBuffer());
  const extension = detectAttachment(fileBytes);
  if (!extension) return null;
  const name = file.name.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 150);
  return { message, peers, fileBytes, extension, lang: fields.get('lang'), name: name || `attachment.${extension}` };
}

export function createWebsiteChatRelay({ siteOrigin, gatewayUrl, apiKey, chatIds, attachments, downloadOrigin }) {
  const origin = new URL(siteOrigin).origin;
  const destination = new URL(gatewayUrl);
  const recipients = [...new Set(chatIds.map(id => id.trim()).filter(Boolean))];

  if (destination.protocol !== 'https:' || !apiKey?.trim() ||
      recipients.length === 0 || !recipients.every(id => PEER_ID.test(id))) {
    throw new TypeError('Configure an HTTPS Lucy gateway, a token, and valid Chat IDs');
  }

  destination.pathname = destination.pathname.replace(/\/+$/, '') + '/api/otp';
  const recent = [];

  return async function relay(request) {
    if (request.method !== 'POST') {
      return Response.json({ ok: false }, { status: 405, headers: { Allow: 'POST' } });
    }
    if (request.headers.get('origin') !== origin) {
      return Response.json({ ok: false }, { status: 403 });
    }
    const type = request.headers.get('content-type')?.split(';')[0].trim();
    const multipart = type === 'multipart/form-data';
    if (type !== 'application/json' && !(multipart && attachments)) {
      return Response.json({ ok: false }, { status: 415 });
    }

    let submission;
    try {
      submission = await readSubmission(request, multipart);
    } catch {
      submission = null;
    }
    if (!submission) return Response.json({ ok: false }, { status: 400 });

    let targets = recipients;
    if (submission.peers != null) {
      if (typeof submission.peers !== 'string') return Response.json({ ok: false }, { status: 400 });
      targets = [...new Set(submission.peers.split(/[\s,]+/).filter(Boolean))];
      if (!targets.length || !targets.every(id => recipients.includes(id))) {
        return Response.json({ ok: false }, { status: 403 });
      }
    }

    const now = Date.now();
    while (recent.length && recent[0] <= now - 60_000) recent.shift();
    if (recent.length >= 20) {
      return Response.json({ ok: false }, { status: 429, headers: { 'Retry-After': '60' } });
    }
    recent.push(now);

    let text = submission.message;
    let attachmentId;
    if (submission.fileBytes) {
      try {
        attachmentId = await attachments.save(submission.fileBytes, submission.extension);
      } catch {
        return Response.json({ ok: false }, { status: 503 });
      }
      const downloadUrl = new URL(new URL(request.url).pathname, downloadOrigin || origin);
      downloadUrl.searchParams.set('file', attachmentId);
      text = [text, `${submission.lang === 'en' ? 'File' : 'Файл'}: ${submission.name}`, downloadUrl.href].filter(Boolean).join('\n');
    }

    let accepted = 0;
    for (let start = 0; start < targets.length; start += 8) {
      const results = await Promise.allSettled(targets.slice(start, start + 8).map(async id => {
        const response = await fetch(destination, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'status',
            api_key: apiKey,
            to_peer_id: id,
            sender_name: new URL(origin).hostname,
            text,
          }),
        });
        return response.ok && (await response.json()).ok === true;
      }));
      accepted += results.filter(result => result.status === 'fulfilled' && result.value).length;
    }

    return Response.json(
      { ok: accepted > 0, partial: accepted > 0 && accepted < targets.length },
      { status: accepted > 0 ? 200 : 502 },
    );
  };
}
