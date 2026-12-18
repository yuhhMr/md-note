import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DATA_DIR = join(process.cwd(), '.data');

export interface WechatConfig {
  openAppId: string;
  openAppSecret: string;
  mpAppId: string;
  mpAppSecret: string;
  callbackBase: string;
}

let envLoaded = false;

/** 按运行模式加载环境文件，已存在的进程环境变量优先。 */
function loadDotEnv(): void {
  if (envLoaded) return;
  envLoaded = true;

  const modeFile = process.env.NODE_ENV === 'development' ? '.env.dev' : '.env.prod';
  for (const filename of [modeFile, '.env']) {
    const path = join(process.cwd(), filename);
    if (!existsSync(path)) continue;
    applyEnvFile(path);
  }
}

function applyEnvFile(path: string): void {
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

/** 公众号凭证仅来自环境配置，不提供浏览器写入接口。 */
export function getWechatConfig(): WechatConfig {
  loadDotEnv();
  return {
    openAppId: (process.env.WECHAT_OPEN_APP_ID ?? '').trim(),
    openAppSecret: (process.env.WECHAT_OPEN_APP_SECRET ?? '').trim(),
    mpAppId: (process.env.WECHAT_MP_APP_ID ?? '').trim(),
    mpAppSecret: (process.env.WECHAT_MP_APP_SECRET ?? '').trim(),
    callbackBase: (process.env.WECHAT_OPEN_CALLBACK_BASE ?? '').trim()
  };
}

export function getMpCredentials(): { appId: string; appSecret: string } | null {
  const config = getWechatConfig();
  if (!config.mpAppId || !config.mpAppSecret) return null;
  return { appId: config.mpAppId, appSecret: config.mpAppSecret };
}

export function getPlatformUrl(): string {
  loadDotEnv();
  return (process.env.XW_PLATFORM_URL ?? 'http://localhost:8080').replace(/\/+$/, '');
}
