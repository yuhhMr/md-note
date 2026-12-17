import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { DATA_DIR } from '../config';
import { appendSetCookie, parseCookies } from './http';

const COOKIE_NAME = 'mdnote_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const SECRET_PATH = join(DATA_DIR, 'session-secret');

export interface SessionUser {
  openid: string;
  nickname: string;
  avatar: string;
}

interface SessionPayload extends SessionUser {
  exp: number;
}

let secretCache: Buffer | null = null;

function getSecret(): Buffer {
  if (secretCache) return secretCache;

  try {
    secretCache = Buffer.from(readFileSync(SECRET_PATH, 'utf8').trim(), 'hex');
    if (secretCache.length === 32) return secretCache;
  } catch {
    // 首次运行：生成并持久化，避免重启后所有会话失效。
  }

  const secret = randomBytes(32);
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(SECRET_PATH, secret.toString('hex'), 'utf8');
  secretCache = secret;
  return secret;
}

function sign(payload: string): string {
  return createHmac('sha256', getSecret()).update(payload).digest('hex');
}

export function createSession(res: ServerResponse, user: SessionUser): void {
  const payload: SessionPayload = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const token = `${encoded}.${sign(encoded)}`;

  appendSetCookie(
    res,
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`
  );
}

export function readSession(req: IncomingMessage): SessionUser | null {
  const token = parseCookies(req)[COOKIE_NAME];
  if (!token) return null;

  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) return null;

  const expected = sign(encoded);
  if (
    expected.length !== signature.length ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return { openid: payload.openid, nickname: payload.nickname, avatar: payload.avatar };
  } catch {
    return null;
  }
}

export function clearSession(res: ServerResponse): void {
  appendSetCookie(res, `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}
