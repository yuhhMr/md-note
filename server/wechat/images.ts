import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, isAbsolute, resolve, sep } from 'node:path';
import type { WechatClient } from './client';
import { WeChatApi, WechatError } from './constants';

/** 公众号正文图片限制：jpg/png，且必须小于 1MB。 */
const MAX_IMAGE_BYTES = 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp']);
const ALLOWED_LOCAL_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);

export interface ImageUpload {
  originalUrl: string;
  cdnUrl: string;
}

interface DataUri {
  mime: string;
  bytes: Uint8Array;
}

/** 提取 HTML 中的所有 img src（保持首次出现顺序、去重）。 */
export function extractImageSources(html: string): string[] {
  const seen = new Set<string>();
  const sources: string[] = [];
  const regex = /<img\b[^>]*?src\s*=\s*(["'])(.*?)\1/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(html)) !== null) {
    const url = match[2].trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    sources.push(url);
  }
  return sources;
}

function parseDataUri(url: string): DataUri | null {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/i.exec(url);
  if (!match) return null;
  const mime = (match[1] ?? '').toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(mime)) return null;
  const isBase64 = Boolean(match[2]);
  const data = match[3];

  try {
    const bytes = isBase64
      ? new Uint8Array(Buffer.from(data, 'base64'))
      : new Uint8Array(Buffer.from(decodeURIComponent(data), 'utf8'));
    return { mime, bytes };
  } catch {
    return null;
  }
}

/**
 * 解析本地图片路径：仅允许项目目录内的非隐藏位图文件，
 * 禁止绝对路径、路径穿越与符号链接逃逸，避免读取服务器敏感文件。
 */
function resolveLocalImagePath(source: string): string {
  if (isAbsolute(source)) {
    throw new WechatError('不支持绝对路径的本地图片');
  }

  let root: string;
  try {
    root = realpathSync(process.cwd());
  } catch {
    throw new WechatError('无法解析本地图片路径');
  }

  const candidate = resolve(root, source);
  if (candidate === root || !candidate.startsWith(`${root}${sep}`)) {
    throw new WechatError('本地图片路径不允许访问');
  }

  const relative = candidate.slice(root.length + 1);
  const segments = relative.split(sep);
  if (segments.some((segment) => !segment || segment.startsWith('.'))) {
    throw new WechatError('本地图片路径不允许访问');
  }
  if (!ALLOWED_LOCAL_IMAGE_EXTENSIONS.has(extname(candidate).toLowerCase())) {
    throw new WechatError('本地图片仅支持 png、jpg、jpeg、gif、webp 格式');
  }
  if (!existsSync(candidate)) {
    throw new WechatError(`本地图片不存在：${relative}`);
  }

  let realPath: string;
  try {
    realPath = realpathSync(candidate);
  } catch {
    throw new WechatError(`本地图片无法读取：${relative}`);
  }
  if (!realPath.startsWith(`${root}${sep}`)) {
    throw new WechatError('本地图片路径不允许访问');
  }
  if (!statSync(realPath).isFile()) {
    throw new WechatError(`本地图片不存在：${relative}`);
  }
  return realPath;
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function extensionFor(mime: string): string {
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('webp')) return 'webp';
  return 'png';
}

/**
 * 把正文里的图片上传到公众号：
 * - data: URI（mermaid 图表等）解码后上传；
 * - 本地相对路径读取后上传；
 * - http(s) 外链保持原样。
 */
export async function uploadContentImages(
  html: string,
  client: WechatClient
): Promise<ImageUpload[]> {
  const sources = extractImageSources(html);
  const uploads: ImageUpload[] = [];

  for (const source of sources) {
    if (/^https?:\/\//i.test(source)) {
      uploads.push({ originalUrl: source, cdnUrl: source });
      continue;
    }

    const dataUri = parseDataUri(source);
    if (dataUri) {
      if (dataUri.bytes.byteLength > MAX_IMAGE_BYTES) {
        throw new WechatError(
          `正文图片超过 1MB（${(dataUri.bytes.byteLength / 1024 / 1024).toFixed(2)}MB），请精简图表后重试`,
          -1
        );
      }
      const response = await client.request('post', WeChatApi.Material.UPLOAD_IMG, {
        upload: {
          buffer: dataUri.bytes,
          filename: `image.${extensionFor(dataUri.mime)}`,
          contentType: dataUri.mime
        }
      });
      const cdnUrl = response.url;
      if (typeof cdnUrl !== 'string' || !/^https?:\/\//i.test(cdnUrl)) {
        throw new WechatError('图片上传失败：响应缺少合法的 url');
      }
      uploads.push({ originalUrl: source, cdnUrl });
      continue;
    }

    if (/^data:/i.test(source)) {
      throw new WechatError('不支持的数据图片格式，仅支持 png、jpg、jpeg、gif、webp');
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(source) && !/^https?:\/\//i.test(source)) {
      throw new WechatError('不支持的图片地址协议');
    }

    const localPath = resolveLocalImagePath(source);
    const bytes = readFileSync(localPath);
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new WechatError(`本地图片超过 1MB：${source}`);
    }
    const response = await client.request('post', WeChatApi.Material.UPLOAD_IMG, {
      upload: { buffer: new Uint8Array(bytes), filename: localPath.split(/[\\/]/).pop() ?? 'image.png' }
    });
    const cdnUrl = response.url;
    if (typeof cdnUrl !== 'string' || !/^https?:\/\//i.test(cdnUrl)) {
      throw new WechatError('图片上传失败：响应缺少合法的 url');
    }
    uploads.push({ originalUrl: source, cdnUrl });
  }

  return uploads;
}

/** 用 CDN 地址替换正文中的原始地址。 */
export function replaceImageSources(html: string, uploads: ImageUpload[]): string {
  return uploads.reduce(
    (acc, item) => acc.split(item.originalUrl).join(escapeAttribute(item.cdnUrl)),
    html
  );
}
