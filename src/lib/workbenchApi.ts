import type {
  AuthStatus,
  ConvertRequest,
  ConvertResponse,
  DraftItem,
  PublishRequest,
  PublishResponse,
  QrLoginTicket,
  ThemeInfo,
  WechatUser,
  WorkbenchCapabilities
} from '../../shared/types';
import { http } from './httpClient';

export const workbenchApi = {
  themes: () => http.get<ThemeInfo[]>('/themes'),

  convert: (payload: ConvertRequest, signal?: AbortSignal) =>
    http.post<ConvertResponse>('/convert', payload, { signal }),

  capabilities: () => http.get<WorkbenchCapabilities>('/capabilities'),

  authStatus: () => http.get<AuthStatus>('/auth/status'),
  createQrLoginTicket: () => http.post<QrLoginTicket>('/auth/qr'),
  login: (payload: { code: string; state: string }) =>
    http.post<{ user: WechatUser }>('/auth/login', payload),
  logout: () => http.post<{ ok: boolean }>('/auth/logout'),

  submitDraft: (payload: PublishRequest) => http.post<PublishResponse>('/wechat/draft', payload),

  drafts: () => http.get<DraftItem[]>('/wechat/drafts'),

  publishDraft: (mediaId: string) => http.post<{ ok: boolean }>('/wechat/publish', { mediaId }),

  deleteDraft: (mediaId: string) => http.post<{ ok: boolean }>('/wechat/draft/delete', { mediaId })
};
