import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY_BYTES = 32 * 1024 * 1024;

export function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(body);
}

export function sendHtml(res: ServerResponse, status: number, html: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.end(html);
}

export async function readJson<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, '请求体过大（上限 32MB），请精简文档内容');
    }
    chunks.push(buffer);
  }

  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {} as T;

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, '请求体必须是 JSON 对象');
    }
    return parsed as T;
  } catch (cause) {
    if (cause instanceof HttpError) throw cause;
    throw new HttpError(400, '请求体不是合法 JSON');
  }
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};

  return header.split(';').reduce<Record<string, string>>((acc, item) => {
    const index = item.indexOf('=');
    if (index === -1) return acc;
    const name = item.slice(0, index).trim();
    const rawValue = item.slice(index + 1).trim();
    if (!name) return acc;
    try {
      acc[name] = decodeURIComponent(rawValue);
    } catch {
      acc[name] = rawValue;
    }
    return acc;
  }, {});
}

export function appendSetCookie(res: ServerResponse, cookie: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookie);
    return;
  }
  const list = Array.isArray(existing) ? existing.map(String) : [String(existing)];
  res.setHeader('Set-Cookie', [...list, cookie]);
}

export function requestOrigin(req: IncomingMessage): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const rawProto = typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim().toLowerCase() : '';
  const proto = rawProto === 'https' || rawProto === 'http' ? rawProto : 'http';
  const rawHost = req.headers.host ?? '';
  const host = /^[a-z0-9.:\-\[\]]+$/i.test(rawHost) ? rawHost : 'localhost:3100';
  return `${proto}://${host}`;
}

/**
 * 校验浏览器跨站请求：跨站 POST/代理调用直接拒绝，缺少 Origin 的非浏览器客户端仍可使用。
 * 与 SameSite Cookie、JSON 请求头配合，防止本地/内网接口被恶意页面 CSRF 调用。
 */
export function isSameOriginRequest(req: IncomingMessage): boolean {
  const fetchSite = req.headers['sec-fetch-site'];
  if (typeof fetchSite === 'string' && fetchSite && !['same-origin', 'same-site', 'none'].includes(fetchSite)) {
    return false;
  }

  const origin = req.headers.origin;
  if (typeof origin !== 'string' || !origin) return true;

  try {
    const originHost = new URL(origin).host;
    const expectedHost = new URL(requestOrigin(req)).host;
    return originHost === expectedHost;
  } catch {
    return false;
  }
}
