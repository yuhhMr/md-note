import type {
  AuthStatus,
  ConvertRequest,
  ConvertResponse,
  DraftItem,
  PublishRequest,
  PublishResponse,
  QrLoginTicket,
  SettingsPayload,
  SettingsView,
  ThemeInfo,
  WechatUser
} from '../../shared/types';
import { http } from './httpClient';

export const workbenchApi = {
  themes: () => http.get<ThemeInfo[]>('/themes'),

  convert: (payload: ConvertRequest, signal?: AbortSignal) =>
    http.post<ConvertResponse>('/convert', payload, { signal }),

  authStatus: () => http.get<AuthStatus>('/auth/status'),

  createQrLogin: () => http.post<QrLoginTicket>('/auth/qr'),

  login: (code: string, state: string) =>
    http.post<{ user: WechatUser }>('/auth/login', { code, state }),

  logout: () => http.post<{ ok: boolean }>('/auth/logout'),

  settings: () => http.get<SettingsView>('/settings'),

  saveSettings: (payload: SettingsPayload) => http.post<SettingsView>('/settings', payload),

  submitDraft: (payload: PublishRequest) => http.post<PublishResponse>('/wechat/draft', payload),

  drafts: () => http.get<DraftItem[]>('/wechat/drafts'),

  publishDraft: (mediaId: string) => http.post<{ ok: boolean }>('/wechat/publish', { mediaId }),

  deleteDraft: (mediaId: string) => http.post<{ ok: boolean }>('/wechat/draft/delete', { mediaId })
};
