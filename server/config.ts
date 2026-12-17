import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const DATA_DIR = join(process.cwd(), '.data');
const CONFIG_PATH = join(DATA_DIR, 'wechat.json');
const ENV_PATH = join(process.cwd(), '.env');

interface StoredConfig {
  openAppId?: string;
  openAppSecret?: string;
  mpAppId?: string;
  mpAppSecret?: string;
  callbackBase?: string;
}

export interface WechatConfig {
  openAppId: string;
  openAppSecret: string;
  mpAppId: string;
  mpAppSecret: string;
  callbackBase: string;
  source: 'env' | 'file' | 'none';
}

let envLoaded = false;
let storedCache: StoredConfig | null = null;

/** 读取 .env（不覆盖已存在的环境变量）。 */
function loadDotEnv(): void {
  if (envLoaded) return;
  envLoaded = true;
  if (!existsSync(ENV_PATH)) return;

  for (const line of readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function readStored(): StoredConfig {
  if (storedCache) return storedCache;
  if (!existsSync(CONFIG_PATH)) {
    storedCache = {};
    return storedCache;
  }
  try {
    storedCache = JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) as StoredConfig;
  } catch {
    storedCache = {};
  }
  return storedCache;
}

export function saveStoredConfig(patch: StoredConfig): void {
  const next: StoredConfig = { ...readStored(), ...patch };
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
  storedCache = next;
}

export function getWechatConfig(): WechatConfig {
  loadDotEnv();
  const stored = readStored();
  const env = process.env;

  const pick = (envKey: string, storedValue?: string): string =>
    (env[envKey] ?? '').trim() || (storedValue ?? '').trim();

  const openAppId = pick('WECHAT_OPEN_APP_ID', stored.openAppId);
  const openAppSecret = pick('WECHAT_OPEN_APP_SECRET', stored.openAppSecret);
  const mpAppId = pick('WECHAT_MP_APP_ID', stored.mpAppId);
  const mpAppSecret = pick('WECHAT_MP_APP_SECRET', stored.mpAppSecret);
  const callbackBase = pick('WECHAT_CALLBACK_BASE', stored.callbackBase);

  const fromEnv = Boolean(env.WECHAT_OPEN_APP_ID || env.WECHAT_MP_APP_ID);
  const fromFile = Boolean(stored.openAppId || stored.mpAppId || stored.openAppSecret || stored.mpAppSecret);

  return {
    openAppId,
    openAppSecret,
    mpAppId,
    mpAppSecret,
    callbackBase,
    source: fromEnv ? 'env' : fromFile ? 'file' : 'none'
  };
}

export function getMpCredentials(): { appId: string; appSecret: string } | null {
  const config = getWechatConfig();
  if (!config.mpAppId || !config.mpAppSecret) return null;
  return { appId: config.mpAppId, appSecret: config.mpAppSecret };
}

/** 对外展示时永远不回传明文 secret。 */
export function maskSecret(value: string): string {
  if (!value) return '';
  if (value.length <= 8) return '*'.repeat(value.length);
  return `${value.slice(0, 4)}${'*'.repeat(Math.min(12, value.length - 8))}${value.slice(-4)}`;
}
