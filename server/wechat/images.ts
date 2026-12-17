import { readFileSync, existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import type { WechatClient } from './client';
import { WeChatApi, WechatError } from './constants';

/** 公众号正文图片限制：jpg/png，且必须小于 1MB。 */
const MAX_IMAGE_BYTES = 1024 * 1024;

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
  const mime = match[1] ?? 'application/octet-stream';
  const isBase64 = Boolean(match[2]);
  const data = match[3];
  const bytes = isBase64
    ? new Uint8Array(Buffer.from(data, 'base64'))
    : new Uint8Array(Buffer.from(decodeURIComponent(data), 'utf8'));
  return { mime, bytes };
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
      if (typeof cdnUrl !== 'string') {
        throw new WechatError('图片上传失败：响应缺少 url');
      }
      uploads.push({ originalUrl: source, cdnUrl });
      continue;
    }

    const localPath = isAbsolute(source) ? source : resolve(process.cwd(), source);
    if (!existsSync(localPath)) {
      throw new WechatError(`本地图片不存在：${localPath}`);
    }
    const bytes = readFileSync(localPath);
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new WechatError(`本地图片超过 1MB：${localPath}`);
    }
    const response = await client.request('post', WeChatApi.Material.UPLOAD_IMG, {
      upload: { buffer: new Uint8Array(bytes), filename: localPath.split(/[\\/]/).pop() ?? 'image.png' }
    });
    const cdnUrl = response.url;
    if (typeof cdnUrl !== 'string') {
      throw new WechatError('图片上传失败：响应缺少 url');
    }
    uploads.push({ originalUrl: source, cdnUrl });
  }

  return uploads;
}

/** 用 CDN 地址替换正文中的原始地址。 */
export function replaceImageSources(html: string, uploads: ImageUpload[]): string {
  return uploads.reduce((acc, item) => acc.split(item.originalUrl).join(item.cdnUrl), html);
}
