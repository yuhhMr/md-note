import { HttpClient } from './httpClient';
import { clearPlatformToken, getPlatformToken, setPlatformToken } from './platformSession';

export interface PlatformNotice {
  noticeId: number;
  title: string;
  content: string | null;
  noticeType: string;
  priority: string;
  read: boolean;
  publishTime: string;
}

interface PageResult<T> {
  records: T[];
  totalRow: number;
}

const noticeHttp = new HttpClient(
  {
    getToken: getPlatformToken,
    onTokenRefreshed: setPlatformToken,
    onUnauthorized: clearPlatformToken
  },
  '/xw-api'
);

/** 开放平台「我的通知」接口，与玄武后台 MyNoticeController 对齐。 */
export const platformNoticeApi = {
  unreadCount: () => noticeHttp.get<number>('/notice/my/unread-count'),

  list: (pageNo = 1, pageSize = 6) =>
    noticeHttp.get<PageResult<PlatformNotice>>('/notice/my', {
      params: { pageNo, pageSize }
    }),

  markRead: (id: number) => noticeHttp.put<unknown>(`/notice/my/${id}/read`),

  markAllRead: () => noticeHttp.put<unknown>('/notice/my/read-all')
};
