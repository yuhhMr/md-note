import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DATA_DIR, getWechatConfig } from '../config';
import type { DraftItem, PublishRequest, PublishResponse } from '../../shared/types';
import { renderArticle } from '../core/article';
import { WechatClient } from './client';
import { WeChatApi, WechatError } from './constants';
import { replaceImageSources, uploadContentImages } from './images';

const THUMB_CACHE_PATH = join(DATA_DIR, 'cache', 'thumb-media-id.json');
const DEFAULT_THUMB_PATH = join(process.cwd(), 'server', 'assets', 'default-thumb.png');

function getClient(): { client: WechatClient; appId: string } {
  const config = getWechatConfig();
  if (!config.mpAppId || !config.mpAppSecret) {
    throw new WechatError('尚未配置公众号 AppID / AppSecret，请先在「发布设置」里填写', -1);
  }
  return { client: new WechatClient(config.mpAppId, config.mpAppSecret), appId: config.mpAppId };
}

async function getThumbMediaId(client: WechatClient): Promise<string> {
  const configured = process.env.WECHAT_MP_THUMB_MEDIA_ID?.trim();
  if (configured) return configured;

  try {
    const cached = JSON.parse(readFileSync(THUMB_CACHE_PATH, 'utf8')) as { mediaId?: string };
    if (cached.mediaId) return cached.mediaId;
  } catch {
    // 无缓存，继续上传默认封面。
  }

  if (!existsSync(DEFAULT_THUMB_PATH)) {
    throw new WechatError(`默认封面缺失：${DEFAULT_THUMB_PATH}`);
  }

  const response = await client.request('post', WeChatApi.Material.ADD_MATERIAL, {
    params: { type: 'image' },
    upload: { path: DEFAULT_THUMB_PATH, field: 'media', contentType: 'image/png' }
  });

  const mediaId = response.media_id;
  if (typeof mediaId !== 'string') {
    throw new WechatError('默认封面上传失败：响应缺少 media_id');
  }

  mkdirSync(dirname(THUMB_CACHE_PATH), { recursive: true });
  writeFileSync(THUMB_CACHE_PATH, JSON.stringify({ mediaId }, null, 2), { encoding: 'utf8', mode: 0o600 });
  return mediaId;
}

function draftEditUrl(mediaId: string): string {
  return `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit&action=edit&type=10&appmsgid=${mediaId}`;
}

/** 渲染正文 → 上传图片 → 新建草稿 →（可选）提交群发。 */
export async function submitDraft(payload: PublishRequest): Promise<PublishResponse> {
  const { client } = getClient();

  const { html } = await renderArticle({
    markdown: payload.markdown,
    theme: payload.theme,
    platform: 'wechat',
    mermaid: payload.mermaid,
    scrollWrappers: false
  });

  const uploads = await uploadContentImages(html, client);
  const content = replaceImageSources(html, uploads);
  const thumbMediaId = await getThumbMediaId(client);

  const created = await client.request('post', WeChatApi.Draft.ADD, {
    payload: {
      articles: [
        {
          title: payload.title || '未命名文档',
          author: payload.author ?? '',
          digest: payload.digest ?? '',
          content,
          content_source_url: '',
          thumb_media_id: thumbMediaId,
          need_open_comment: 0,
          only_fans_can_comment: 0
        }
      ]
    }
  });

  const mediaId = created.media_id;
  if (typeof mediaId !== 'string') {
    throw new WechatError('创建草稿失败：响应缺少 media_id');
  }

  if (payload.publish) {
    await client.request('post', WeChatApi.Publish.SUBMIT, { payload: { media_id: mediaId } });
  }

  return {
    mediaId,
    draftUrl: draftEditUrl(mediaId),
    uploadedImages: uploads.filter((item) => item.originalUrl !== item.cdnUrl).length
  };
}

export async function listDrafts(offset = 0, count = 10): Promise<DraftItem[]> {
  const { client } = getClient();
  const data = await client.request('post', WeChatApi.Draft.BATCH_GET, {
    payload: { offset, count, no_content: 1 }
  });

  const items = Array.isArray(data.item) ? (data.item as Array<Record<string, unknown>>) : [];
  return items
    .map((item) => {
      const news = Array.isArray(item.content)
        ? (item.content as Array<Record<string, unknown>>)[0]
        : undefined;
      const mediaId = typeof item.media_id === 'string' ? item.media_id : '';
      return {
        mediaId,
        title: typeof news?.title === 'string' ? news.title : '未命名草稿',
        digest: typeof news?.digest === 'string' ? news.digest : '',
        updateTime: typeof item.update_time === 'number' ? item.update_time : 0,
        cover: typeof news?.thumb_url === 'string' ? news.thumb_url : '',
        url: draftEditUrl(mediaId)
      };
    })
    .filter((item) => item.mediaId);
}

export async function publishDraft(mediaId: string): Promise<void> {
  const { client } = getClient();
  await client.request('post', WeChatApi.Publish.SUBMIT, { payload: { media_id: mediaId } });
}

export async function deleteDraft(mediaId: string): Promise<void> {
  const { client } = getClient();
  await client.request('post', WeChatApi.Draft.DELETE, { payload: { media_id: mediaId } });
}
