import type { QuoteTag } from './quoteCategories';
import { HttpClient } from './httpClient';
import { clearPlatformToken, getPlatformToken, setPlatformToken } from './platformSession';

export interface NoteQuoteItem {
  id: number;
  text: string;
  author: string;
  source: string;
  tag: QuoteTag;
  likes: number;
  userLikes: number;
}

const noteHttp = new HttpClient(
  {
    getToken: getPlatformToken,
    onTokenRefreshed: setPlatformToken,
    onUnauthorized: clearPlatformToken
  },
  '/xw-api'
);

/** 玄武 note 模块首页诗词接口（需平台登录态）。 */
export const noteQuotesApi = {
  recommend: (excludeIds: Array<string | number> = []) =>
    noteHttp.get<NoteQuoteItem>(
      '/note/quote/recommend',
      excludeIds.length > 0 ? { params: { excludeIds: excludeIds.join(',') } } : {}
    ),

  adjustLike: (id: number, delta: 1 | -1) =>
    noteHttp.post<NoteQuoteItem>(
      `/note/quote/${id}/like`,
      { delta },
      // 快速连点会连续发送相同请求体，传入 signal 跳过写请求去重。
      { signal: new AbortController().signal }
    )
};
