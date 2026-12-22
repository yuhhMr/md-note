import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DATA_DIR } from '../config';
import {
  buildWechatUrl,
  isWechatError,
  WeChatApi,
  WechatError
} from './constants';

const TOKEN_CACHE_PATH = join(DATA_DIR, 'cache', 'wechat-token.json');
const EARLY_EXPIRY_SECONDS = 5 * 60;

interface TokenCache {
  appId: string;
  token: string;
  expiresAt: number;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
}

export interface WechatRequestOptions {
  payload?: unknown;
  /** multipart 上传：传缓冲区 + 文件名，或本地路径 */
  upload?: {
    buffer?: Uint8Array;
    path?: string;
    filename?: string;
    field?: string;
    contentType?: string;
  };
  params?: Record<string, string | number>;
}

/** 公众号 API 客户端：access_token 缓存、JSON / multipart 请求。 */
export class WechatClient {
  constructor(
    private readonly appId: string,
    private readonly appSecret: string
  ) {}

  async getAccessToken(): Promise<string> {
    const cached = this.readCache();
    if (cached) return cached.token;
    return this.refreshToken();
  }

  async refreshToken(): Promise<string> {
    const url = buildWechatUrl(WeChatApi.Auth.TOKEN, undefined, {
      grant_type: 'client_credential',
      appid: this.appId,
      secret: this.appSecret
    });

    const data = await this.fetchJson(url, { method: 'GET' }, '获取 access_token');

    const token = data as TokenResponse;
    if (typeof token.access_token !== 'string' || typeof token.expires_in !== 'number') {
      throw new WechatError('获取 access_token 失败：响应缺少 access_token 或 expires_in');
    }

    this.writeCache({
      appId: this.appId,
      token: token.access_token,
      expiresAt: Math.floor(Date.now() / 1000) + token.expires_in
    });

    return token.access_token;
  }

  async request(
    method: 'get' | 'post',
    endpoint: string,
    options: WechatRequestOptions = {}
  ): Promise<Record<string, unknown>> {
    const accessToken = await this.getAccessToken();
    const url = buildWechatUrl(endpoint, accessToken, options.params);

    let init: RequestInit;
    if (method === 'get') {
      init = { method: 'GET' };
    } else if (options.upload) {
      init = { method: 'POST', body: await buildUploadBody(options.upload) };
    } else {
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: options.payload === undefined ? undefined : JSON.stringify(options.payload)
      };
    }

    return this.fetchJson(url, init, `调用 ${endpoint}`);
  }

  private async fetchJson(url: string, init: RequestInit, action: string): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (cause) {
      throw new WechatError(
        `${action}失败：网络错误（${cause instanceof Error ? cause.message : String(cause)}），请确认调用 IP 已加入公众号 IP 白名单`
      );
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new WechatError(`${action}失败：响应不是合法 JSON（HTTP ${response.status}）`);
    }

    if (!response.ok) {
      throw new WechatError(`${action}失败：HTTP ${response.status} ${response.statusText}`);
    }

    if (isWechatError(data)) {
      throw new WechatError(`${action}失败：errcode=${data.errcode}，errmsg=${data.errmsg}`, data.errcode);
    }

    return data as Record<string, unknown>;
  }

  private readCache(): TokenCache | null {
    try {
      const parsed = JSON.parse(readFileSync(TOKEN_CACHE_PATH, 'utf8')) as TokenCache;
      if (
        parsed.appId === this.appId &&
        typeof parsed.token === 'string' &&
        Math.floor(Date.now() / 1000) + EARLY_EXPIRY_SECONDS < parsed.expiresAt
      ) {
        return parsed;
      }
    } catch {
      // 缓存缺失或损坏：走刷新流程。
    }
    return null;
  }

  private writeCache(cache: TokenCache): void {
    mkdirSync(dirname(TOKEN_CACHE_PATH), { recursive: true });
    writeFileSync(TOKEN_CACHE_PATH, JSON.stringify(cache, null, 2), { encoding: 'utf8', mode: 0o600 });
  }
}

async function buildUploadBody(upload: NonNullable<WechatRequestOptions['upload']>): Promise<FormData> {
  const field = upload.field ?? 'media';
  let bytes: Uint8Array;
  let filename = upload.filename ?? 'file';

  if (upload.buffer) {
    bytes = upload.buffer;
  } else if (upload.path) {
    bytes = readFileSync(upload.path);
    filename = upload.filename ?? upload.path.split(/[\\/]/).pop() ?? 'file';
  } else {
    throw new WechatError('上传参数缺失：需要 buffer 或 path');
  }

  const body = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;

  const form = new FormData();
  form.set(field, new Blob([body], { type: upload.contentType ?? 'application/octet-stream' }), filename);
  return form;
}
