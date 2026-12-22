import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { handleApi, warmup } from './api/index';
import { proxyPlatform } from './api/platformProxy';

const PORT = Number(process.env.PORT ?? 3100);
const HOST = process.env.HOST ?? '127.0.0.1';
const DIST_DIR = resolve(process.cwd(), 'dist');

const STATIC_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: http: https:",
  "font-src 'self' data:",
  "connect-src 'self' http: https:",
  "frame-src 'self' https://open.weixin.qq.com",
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "form-action 'self'"
].join('; ');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon'
};

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  if (req.url?.startsWith('/api/')) {
    await handleApi(req, res);
    return;
  }
  if (req.url?.startsWith('/xw-api/')) {
    proxyPlatform(req, res);
    return;
  }
  serveStatic(req, res);
});

function serveStatic(req: IncomingMessage, res: ServerResponse): void {
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Method Not Allowed');
    return;
  }

  if (!existsSync(DIST_DIR)) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('未找到 dist 目录，请先执行 npm run build');
    return;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  } catch {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Bad Request');
    return;
  }

  if (pathname.includes('\0')) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  const relative = normalize(pathname).replace(/^([/\\])+/, '');
  const distRoot = resolve(DIST_DIR);
  let filePath = resolve(distRoot, relative);

  // dist/server 是 API 进程的构建产物，不属于静态资源，禁止直接下载。
  if (relative.split(/[\\/]/)[0] === 'server') {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Forbidden');
    return;
  }

  if (filePath !== distRoot && !filePath.startsWith(`${distRoot}${sep}`)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = join(distRoot, 'index.html');
  }

  res.setHeader('Content-Security-Policy', STATIC_CSP);
  res.setHeader('Content-Type', MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream');
  if (method === 'HEAD') {
    res.end();
    return;
  }
  res.end(readFileSync(filePath));
}

server.listen(PORT, HOST, () => {
  console.log(`md-note 已启动：http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  // 端口就绪后再预热渲染模块，缩短首次转换的等待。
  warmup();
});
