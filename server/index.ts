import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { handleApi, warmup } from './api/index';
import { proxyPlatform } from './api/platformProxy';

const PORT = Number(process.env.PORT ?? 3100);
const HOST = process.env.HOST ?? '127.0.0.1';
const DIST_DIR = resolve(process.cwd(), 'dist');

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
  if (req.url?.startsWith('/api/')) {
    await handleApi(req, res);
    return;
  }
  if (req.url?.startsWith('/xw-api/')) {
    proxyPlatform(req, res);
    return;
  }
  serveStatic(req.url ?? '/', res);
});

function serveStatic(rawUrl: string, res: import('node:http').ServerResponse): void {
  if (!existsSync(DIST_DIR)) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('未找到 dist 目录，请先执行 npm run build');
    return;
  }

  const pathname = decodeURIComponent(new URL(rawUrl, 'http://localhost').pathname);
  const relative = normalize(pathname).replace(/^([/\\])+/, '');
  let filePath = join(DIST_DIR, relative);

  // dist/server 是 API 进程的构建产物，不属于静态资源，禁止直接下载。
  if (relative.split(/[\\/]/)[0] === 'server') {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Forbidden');
    return;
  }

  if (!filePath.startsWith(DIST_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = join(DIST_DIR, 'index.html');
  }

  res.setHeader('Content-Type', MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream');
  res.end(readFileSync(filePath));
}

server.listen(PORT, HOST, () => {
  console.log(`md-note 已启动：http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  // 端口就绪后再预热渲染模块，缩短首次转换的等待。
  warmup();
});
