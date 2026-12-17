import type {
  AuthStatus,
  ConvertRequest,
  ConvertResponse,
  DraftItem,
  PublishRequest,
  PublishResponse,
  SettingsPayload,
  SettingsView,
  ThemeInfo,
  WechatUser
} from '../../shared/types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers
    }
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `请求失败（HTTP ${response.status}）`);
  }
  return data as T;
}

export const api = {
  themes: () => request<ThemeInfo[]>('/api/themes'),

  convert: (payload: ConvertRequest, signal?: AbortSignal) =>
    request<ConvertResponse>('/api/convert', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal
    }),

  authStatus: () => request<AuthStatus>('/api/auth/status'),

  createQrLogin: () => request<{ url: string; state: string }>('/api/auth/qr', { method: 'POST' }),

  login: (code: string, state: string) =>
    request<{ user: WechatUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ code, state })
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  settings: () => request<SettingsView>('/api/settings'),

  saveSettings: (payload: SettingsPayload) =>
    request<SettingsView>('/api/settings', { method: 'POST', body: JSON.stringify(payload) }),

  submitDraft: (payload: PublishRequest) =>
    request<PublishResponse>('/api/wechat/draft', { method: 'POST', body: JSON.stringify(payload) }),

  drafts: () => request<DraftItem[]>('/api/wechat/drafts'),

  publishDraft: (mediaId: string) =>
    request<{ ok: boolean }>('/api/wechat/publish', {
      method: 'POST',
      body: JSON.stringify({ mediaId })
    }),

  deleteDraft: (mediaId: string) =>
    request<{ ok: boolean }>('/api/wechat/draft/delete', {
      method: 'POST',
      body: JSON.stringify({ mediaId })
    })
};
