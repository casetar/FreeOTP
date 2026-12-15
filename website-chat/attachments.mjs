import { randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const TTL_MS = 24 * 60 * 60 * 1000;
const FILE_ID = /^[a-f0-9]{64}\.(png|jpg|webp|pdf)$/;

export function detectAttachment(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpg';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (bytes.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  return null;
}

export function createAttachmentStore(directory) {
  async function removeExpired() {
    for (const id of await readdir(directory)) {
      if (!FILE_ID.test(id)) continue;
      const path = join(directory, id);
      try {
        if (Date.now() - (await stat(path)).mtimeMs >= TTL_MS) await unlink(path);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }

  return {
    async save(bytes, extension) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await removeExpired();
      const id = randomBytes(32).toString('hex') + '.' + extension;
      await writeFile(join(directory, id), bytes, { flag: 'wx', mode: 0o600 });
      return id;
    },

    async download(request) {
      const id = new URL(request.url).searchParams.get('file');
      if (!id || !FILE_ID.test(id)) return new Response(null, { status: 404 });
      const path = join(directory, id);
      try {
        if (Date.now() - (await stat(path)).mtimeMs >= TTL_MS) {
          await unlink(path);
          return new Response(null, { status: 404 });
        }
        const bytes = await readFile(path);
        return new Response(bytes, {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': `attachment; filename="lucy-attachment.${id.split('.')[1]}"`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
          },
        });
      } catch (error) {
        if (error.code === 'ENOENT') return new Response(null, { status: 404 });
        throw error;
      }
    },
  };
}
