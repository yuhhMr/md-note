import { randomBytes } from 'node:crypto';
import { getWechatConfig } from '../config';
import type { SessionUser } from './session';
import { HttpError } from './http';
import { WeChatApi, buildWechatUrl, isWechatError, WechatError } from '../wechat/constants';

const STATE_TTL_MS = 5 * 60 * 1000;
const stateStore = new Map<string, number>();

/** 生成开放平台扫码登录地址（qrconnect），同时登记一次性 state。 */
export function createQrLoginUrl(origin: string): { url: string; state: string; expiresIn: number } {
  const config = getWechatConfig();
  if (!config.openAppId || !config.openAppSecret) {
    throw new HttpError(
      400,
      '尚未配置微信开放平台网站应用 AppID / AppSecret，请在 .env.dev 或 .env.prod 中配置后重启服务。'
    );
  }

  const state = randomBytes(12).toString('hex');
  stateStore.set(state, Date.now() + STATE_TTL_MS);
  cleanupStates();

  const base = (config.callbackBase || origin).replace(/\/+$/, '');
  const redirectUri = `${base}/api/auth/callback`;

  const params = new URLSearchParams({
    appid: config.openAppId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'snsapi_login',
    state
  });

  const url = `https://open.weixin.qq.com/connect/qrconnect?${params.toString()}&self_redirect=true#wechat_redirect`;
  return { url, state, expiresIn: STATE_TTL_MS / 1000 };
}

export function consumeState(state: string): void {
  const expiresAt = stateStore.get(state);
  stateStore.delete(state);
  if (!expiresAt || expiresAt < Date.now()) {
    throw new HttpError(400, '登录 state 已失效，请重新扫码');
  }
}

function cleanupStates(): void {
  const now = Date.now();
  for (const [state, expiresAt] of stateStore) {
    if (expiresAt < now) stateStore.delete(state);
  }
}

/** code → access_token → 用户资料。 */
export async function exchangeCodeForUser(code: string): Promise<SessionUser> {
  const config = getWechatConfig();
  if (!config.openAppId || !config.openAppSecret) {
    throw new HttpError(400, '尚未配置微信开放平台凭证');
  }

  const tokenUrl = buildWechatUrl(WeChatApi.OAuth.ACCESS_TOKEN, undefined, {
    appid: config.openAppId,
    secret: config.openAppSecret,
    code,
    grant_type: 'authorization_code'
  });

  const tokenData = await fetchJson(tokenUrl, '获取网页授权 access_token');
  const accessToken = tokenData.access_token;
  const openid = tokenData.openid;

  if (typeof accessToken !== 'string' || typeof openid !== 'string') {
    throw new WechatError('网页授权失败：响应缺少 access_token 或 openid');
  }

  const userUrl = buildWechatUrl(WeChatApi.OAuth.USER_INFO, undefined, {
    access_token: accessToken,
    openid,
    lang: 'zh_CN'
  });
  const profile = await fetchJson(userUrl, '获取微信用户资料');

  return {
    openid,
    nickname: typeof profile.nickname === 'string' && profile.nickname ? profile.nickname : '微信用户',
    avatar: typeof profile.headimgurl === 'string' ? profile.headimgurl : ''
  };
}

async function fetchJson(url: string, action: string): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (cause) {
    throw new WechatError(`${action}失败：网络错误（${cause instanceof Error ? cause.message : String(cause)}）`);
  }

  const data = (await response.json().catch(() => null)) as unknown;
  if (!data || typeof data !== 'object') {
    throw new WechatError(`${action}失败：响应不是合法 JSON（HTTP ${response.status}）`);
  }
  if (isWechatError(data)) {
    throw new WechatError(`${action}失败：errcode=${data.errcode}，errmsg=${data.errmsg}`, data.errcode);
  }
  return data as Record<string, unknown>;
}

export function buildCallbackPage(params: { code?: string; state?: string; error?: string }): string {
  const payload = JSON.stringify({
    type: 'mdnote-wechat-login',
    code: params.code ?? '',
    state: params.state ?? '',
    error: params.error ?? ''
  })
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  return `<!doctype html>
<html lang="zh-CN">
  <head><meta charset="utf-8" /><title>微信登录</title></head>
  <body style="font-family:sans-serif;padding:24px;color:#646a73;">
    <p id="tip">正在完成登录…</p>
    <script>
      (function () {
        var payload = ${payload};
        var targetOrigin = window.location.origin;
        try { if (window.parent && window.parent !== window) window.parent.postMessage(payload, targetOrigin); } catch (e) {}
        try { if (window.opener) window.opener.postMessage(payload, targetOrigin); } catch (e) {}
        document.getElementById('tip').textContent = payload.error ? '登录失败：' + payload.error : '登录成功，请回到原页面。';
      })();
    </script>
  </body>
</html>`;
}
