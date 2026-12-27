/** Sends files over HTTP, in parts when asked: browsers need that to jump around a recording. */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.m4a': 'audio/mp4', '.wav': 'audio/wav',
};

export async function sendFile(file: string, request: Request, cache: string): Promise<Response | null> {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return null;
  const headers = new Headers({ 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': cache, 'accept-ranges': 'bytes' });
  const range = /^bytes=(?=.*\d)(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  let start = 0;
  let end = info.size - 1;
  if (range) {
    start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(end, Number(range[2])) : end;
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${info.size}` } });
    headers.set('content-range', `bytes ${start}-${end}/${info.size}`);
  }
  headers.set('content-length', `${end - start + 1}`);
  const body = request.method === 'HEAD' ? null : (Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream);
  return new Response(body, { status: range ? 206 : 200, headers });
}
