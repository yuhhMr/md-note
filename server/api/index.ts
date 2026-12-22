import type { IncomingMessage, ServerResponse } from 'node:http';
import { getWechatConfig } from '../config';
import { THEMES } from '../core/themes';
import { WechatError } from '../wechat/constants';
import type {
  AuthStatus,
  ConvertRequest,
  ConvertResponse,
  PublishRequest,
  WorkbenchCapabilities
} from '../../shared/types';
import { buildCallbackPage, consumeState, createQrLoginUrl, exchangeCodeForUser } from './auth';
import { HttpError, isSameOriginRequest, readJson, requestOrigin, sendHtml, sendJson } from './http';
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
    if (method !== 'GET' && method !== 'HEAD' && !isSameOriginRequest(req)) {
      throw new HttpError(403, '请求来源校验失败');
    }

    // 本机使用保留免登录流程；一旦通过公网访问，公众号凭证相关接口必须已登录。
    if (url.pathname.startsWith('/api/wechat/') && !isLoopbackRequest(req) && !readSession(req)) {
      throw new HttpError(401, '请先登录后再操作公众号');
    }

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

    if (method === 'GET' && url.pathname === '/api/capabilities') {
      sendJson(res, 200, buildCapabilities());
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
      const body = await readJson<{ code?: unknown; state?: unknown }>(req);
      if (typeof body.code !== 'string' || typeof body.state !== 'string' || !body.code || !body.state) {
        throw new HttpError(400, '缺少 code 或 state');
      }
      consumeState(body.state);
      const user = await exchangeCodeForUser(body.code);
      createSession(req, res, user);
      sendJson(res, 200, { user });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/auth/logout') {
      clearSession(req, res);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/wechat/draft') {
      const body = await readJson<PublishRequest>(req);
      if (typeof body.markdown !== 'string' || !body.markdown.trim()) {
        throw new HttpError(400, 'markdown 不能为空');
      }
      if (typeof body.title !== 'string' || !body.title.trim()) {
        throw new HttpError(400, '标题不能为空');
      }
      if (body.author !== undefined && typeof body.author !== 'string') {
        throw new HttpError(400, 'author 字段必须是字符串');
      }
      if (body.digest !== undefined && typeof body.digest !== 'string') {
        throw new HttpError(400, 'digest 字段必须是字符串');
      }
      const { submitDraft } = await loadDrafts();
      sendJson(res, 200, await submitDraft({ ...body, title: body.title.trim() }));
      return;
    }

    if (method === 'GET' && url.pathname === '/api/wechat/drafts') {
      const rawOffset = Number(url.searchParams.get('offset') ?? '0');
      const rawCount = Number(url.searchParams.get('count') ?? '10');
      const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.min(Math.floor(rawOffset), 10_000)) : 0;
      const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(Math.floor(rawCount), 20)) : 10;
      const { listDrafts } = await loadDrafts();
      sendJson(res, 200, await listDrafts(offset, count));
      return;
    }

    if (method === 'POST' && url.pathname === '/api/wechat/publish') {
      const body = await readJson<{ mediaId?: unknown }>(req);
      if (typeof body.mediaId !== 'string' || !body.mediaId.trim() || body.mediaId.length > 512) {
        throw new HttpError(400, '缺少 mediaId');
      }
      const { publishDraft } = await loadDrafts();
      await publishDraft(body.mediaId.trim());
      sendJson(res, 200, { ok: true });
      return;
    }

    if (method === 'POST' && url.pathname === '/api/wechat/draft/delete') {
      const body = await readJson<{ mediaId?: unknown }>(req);
      if (typeof body.mediaId !== 'string' || !body.mediaId.trim() || body.mediaId.length > 512) {
        throw new HttpError(400, '缺少 mediaId');
      }
      const { deleteDraft } = await loadDrafts();
      await deleteDraft(body.mediaId.trim());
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
    console.error('[api]', cause);
    sendJson(res, 500, { error: '服务器内部错误' });
  }
}

function isLoopbackRequest(req: IncomingMessage): boolean {
  const address = req.socket.remoteAddress ?? '';
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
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

function buildCapabilities(): WorkbenchCapabilities {
  const config = getWechatConfig();
  return {
    draft: {
      configured: Boolean(config.mpAppId && config.mpAppSecret),
      appId: config.mpAppId
    }
  };
}
