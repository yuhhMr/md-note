import { request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { getPlatformUrl } from '../config';
import { isSameOriginRequest, sendJson } from './http';

/** 将 /xw-api 同源转发到 xw-platform，避免浏览器跨域并保留 Bearer 头。 */
export function proxyPlatform(req: IncomingMessage, res: ServerResponse): void {
  if (!isSameOriginRequest(req)) {
    sendJson(res, 403, { error: '请求来源校验失败' });
    return;
  }
  const source = new URL(req.url ?? '/', 'http://localhost');
  const base = new URL(getPlatformUrl());
  const transport = base.protocol === 'https:' ? httpsRequest : httpRequest;

  const upstream = transport(
    {
      protocol: base.protocol,
      hostname: base.hostname,
      port: base.port,
      method: req.method,
      path: `${source.pathname.replace(/^\/xw-api/, '')}${source.search}`,
      headers: { ...req.headers, host: base.host }
    },
    (upstreamResponse) => {
      res.statusCode = upstreamResponse.statusCode ?? 502;
      for (const [name, value] of Object.entries(upstreamResponse.headers)) {
        if (value === undefined || ['connection', 'keep-alive', 'transfer-encoding'].includes(name)) continue;
        res.setHeader(name, value);
      }
      upstreamResponse.pipe(res);
    }
  );

  upstream.setTimeout(10_000, () => upstream.destroy(new Error('玄武平台响应超时')));
  upstream.on('error', () => {
    if (res.headersSent) {
      res.end();
      return;
    }
    sendJson(res, 503, { error: '无法连接玄武平台，请确认 xw-platform 后端已启动。' });
  });

  req.pipe(upstream);
}
