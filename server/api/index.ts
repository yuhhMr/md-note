import type { IncomingMessage, ServerResponse } from 'node:http';
import { getWechatConfig, maskSecret, saveStoredConfig } from '../config';
import { THEMES } from '../core/themes';
import { WechatError } from '../wechat/constants';
import type {
  AuthStatus,
  ConvertRequest,
  ConvertResponse,
  PublishRequest,
  SettingsPayload,
  SettingsView
} from '../../shared/types';
import { buildCallbackPage, consumeState, createQrLoginUrl, exchangeCodeForUser } from './auth';
import { HttpError, readJson, requestOrigin, sendHtml, sendJson } from './http';
import { clearSession, createSession, readSession } from './session';

// 渲染与公众号模块依赖较重（remark / juice / highlight.js），
// 拆成动态 import，让 HTTP 服务先可用，再在后台预热。
type ArticleModule = typeof import('../core/article');
type DraftsModule = typeof import('../wechat/drafts');

let articleModule: Promise<ArticleModule> | null = null;
let draftsModule: Promise<DraftsModule> | null = null;

const loadArticle = (): Promise<ArticleModule> => (articleModule ??= import('../core/article'));
const loadDrafts = (): Promise<DraftsModule> => (draftsModule ??= import('../wechat/drafts'));

/** 预热耗时模块，避免首次转换卡顿。 */
export function warmup(): void {
  void loadArticle();
  void loadDrafts();
}

/**
 * 单体 web 的唯一 HTTP 入口：
 * - 开发环境由 vite.config.ts 以中间件方式挂载；
 * - 生产环境由 server/index.ts 调用。
 */
export async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const method = req.method ?? 'GET';

  try {
    if (method === 'POST' && url.pathname === '/api/convert') {
      const body = await readJson<ConvertRequest>(req);
      if (typeof body.markdown !== 'string') {
        throw new HttpError(400, 'markdown 字段必须是字符串');
      }
      const { renderArticle } = await loadArticle();
      sendJson(res, 200, (await renderArticle(body)) satisfies ConvertResponse);
      return;
    }

    if (method === 'GET' && url.pathname === '/api/themes') {
      sendJson(res, 200, THEMES);
      return;
    }

    if (method === 'GET' && url.pathname === '/api/auth/status') {
      sendJson(res, 200, buildAuthStatus(req));
      return;
    }

    if (method === 'POST' && url.pathname === '/api/auth/qr') {
      sendJson(res, 200, createQrLoginUrl(requestOrigin(req)));
      return;
    }

    if (method === 'GET' && url.pathname === '/api/auth/callback') {
      sendHtml(
        res,
        200,
        buildCallbackPage({
          code: url.searchParams.get('code') ?? undefined,
          state: url.searchParams.get('state') ?? undefined,
          error: url.searchParams.get('error_description') ?? url.searchParams.get('error') ?? undefined
        })
      );
      return;
    }

    if (method === 'POST' && url.pathname === '/api/auth/login') {
      const body = await readJson<{ code?: string; state?: string }>(req);
      if (!body.code || !body.state) {
        throw new HttpError(400, '缺少 code 或 state');
      }
      consumeState(body.state);
      const user = await exchangeCodeForUser(body.code);
      createSession(res, user);
      sendJson(res, 200, { user });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/auth/logout') {
      clearSession(res);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url.pathname === '/api/settings') {
      if (method === 'GET') {
        sendJson(res, 200, buildSettingsView());
        return;
      }
      if (method === 'POST') {
        const body = await readJson<SettingsPayload>(req);
        const patch: Record<string, string> = {};

        const assign = (key: string, value: string | undefined, isSecret = false) => {
          if (value === undefined) return;
          const trimmed = value.trim();
          // 掩码或空值视为“保持不变”，避免前端回填把真实密钥覆盖成星号。
          if (isSecret && (!trimmed || trimmed.includes('*'))) return;
          patch[key] = trimmed;
        };

        assign('openAppId', body.openAppId);
        assign('openAppSecret', body.openAppSecret, true);
        assign('mpAppId', body.mpAppId);
        assign('mpAppSecret', body.mpAppSecret, true);
        assign('callbackBase', body.callbackBase);

        saveStoredConfig(patch);
        sendJson(res, 200, buildSettingsView());
        return;
      }
    }

    if (method === 'POST' && url.pathname === '/api/wechat/draft') {
      const body = await readJson<PublishRequest>(req);
      if (typeof body.markdown !== 'string' || !body.markdown.trim()) {
        throw new HttpError(400, 'markdown 不能为空');
      }
      if (!body.title?.trim()) {
        throw new HttpError(400, '标题不能为空');
      }
      const { submitDraft } = await loadDrafts();
      sendJson(res, 200, await submitDraft({ ...body, title: body.title.trim() }));
      return;
    }

    if (method === 'GET' && url.pathname === '/api/wechat/drafts') {
      const offset = Number(url.searchParams.get('offset') ?? '0');
      const count = Number(url.searchParams.get('count') ?? '10');
      const { listDrafts } = await loadDrafts();
      sendJson(res, 200, await listDrafts(Number.isFinite(offset) ? offset : 0, Number.isFinite(count) ? count : 10));
      return;
    }

    if (method === 'POST' && url.pathname === '/api/wechat/publish') {
      const body = await readJson<{ mediaId?: string }>(req);
      if (!body.mediaId) throw new HttpError(400, '缺少 mediaId');
      const { publishDraft } = await loadDrafts();
      await publishDraft(body.mediaId);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/wechat/draft/delete') {
      const body = await readJson<{ mediaId?: string }>(req);
      if (!body.mediaId) throw new HttpError(400, '缺少 mediaId');
      const { deleteDraft } = await loadDrafts();
      await deleteDraft(body.mediaId);
      sendJson(res, 200, { ok: true });
      return;
    }

    sendJson(res, 404, { error: `未知接口：${method} ${url.pathname}` });
  } catch (cause) {
    if (cause instanceof HttpError) {
      sendJson(res, cause.status, { error: cause.message });
      return;
    }
    if (cause instanceof WechatError) {
      sendJson(res, 400, { error: cause.message, code: cause.errcode });
      return;
    }
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error('[api]', message);
    sendJson(res, 500, { error: message });
  }
}

function buildAuthStatus(req: IncomingMessage): AuthStatus {
  const config = getWechatConfig();
  return {
    qr: {
      configured: Boolean(config.openAppId && config.openAppSecret),
      appId: config.openAppId
    },
    draft: {
      configured: Boolean(config.mpAppId && config.mpAppSecret),
      appId: config.mpAppId
    },
    user: readSession(req)
  };
}

function buildSettingsView(): SettingsView {
  const config = getWechatConfig();
  return {
    openAppId: config.openAppId,
    openAppSecret: maskSecret(config.openAppSecret),
    mpAppId: config.mpAppId,
    mpAppSecret: maskSecret(config.mpAppSecret),
    callbackBase: config.callbackBase,
    source: config.source
  };
}
