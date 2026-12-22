import type { QuoteTag } from './quoteCategories';

/** 未登录用户内置的 6 条诗词，直接保存在代码中，不依赖外部词库文件。 */
export interface GuestQuote {
  id: string;
  text: string;
  author: string;
  source: string;
  tag: QuoteTag;
}

export const GUEST_QUOTES: readonly GuestQuote[] = [
  {
    id: 'guest-1',
    text: '文章本天成，妙手偶得之。',
    author: '陆游',
    source: '《文章》',
    tag: '文章'
  },
  {
    id: 'guest-2',
    text: '人生若只如初见，何事秋风悲画扇。',
    author: '纳兰性德',
    source: '《木兰花·拟古决绝词柬友》',
    tag: '情'
  },
  {
    id: 'guest-3',
    text: '稻花香里说丰年，听取蛙声一片。',
    author: '辛弃疾',
    source: '《西江月·夜行黄沙道中》',
    tag: '景'
  },
  {
    id: 'guest-4',
    text: '三十功名尘与土，八千里路云和月。',
    author: '岳飞',
    source: '《满江红·写怀》',
    tag: '志'
  },
  {
    id: 'guest-5',
    text: '纸上得来终觉浅，绝知此事要躬行。',
    author: '陆游',
    source: '《冬夜读书示子聿》',
    tag: '文章'
  },
  {
    id: 'guest-6',
    text: '回首向来萧瑟处，归去，也无风雨也无晴。',
    author: '苏轼',
    source: '《定风波》',
    tag: '意气'
  }
];

export const MAX_USER_QUOTE_LIKES = 99;
export const MAX_TOTAL_QUOTE_LIKES = 100000;
const GUEST_LIKES_STORAGE_KEY = 'mdnote:guest-quote-likes.v1';

export type GuestQuoteLikes = Record<string, number>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function readGuestQuoteLikes(): GuestQuoteLikes {
  try {
    const raw = window.localStorage.getItem(GUEST_LIKES_STORAGE_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};

    const next: GuestQuoteLikes = {};
    for (const [quoteId, count] of Object.entries(parsed)) {
      if (typeof count !== 'number' || !Number.isFinite(count)) continue;
      const normalized = Math.min(MAX_USER_QUOTE_LIKES, Math.max(0, Math.floor(count)));
      if (normalized > 0) next[quoteId] = normalized;
    }
    return next;
  } catch {
    return {};
  }
}

export function saveGuestQuoteLikes(likes: GuestQuoteLikes): void {
  try {
    window.localStorage.setItem(GUEST_LIKES_STORAGE_KEY, JSON.stringify(likes));
  } catch {
    // 本地存储不可用时保留当前会话内点赞状态。
  }
}

export function formatQuoteLikeCount(count: number): string {
  if (count >= MAX_USER_QUOTE_LIKES) return '99+';
  return String(Math.max(0, Math.floor(count)));
}
