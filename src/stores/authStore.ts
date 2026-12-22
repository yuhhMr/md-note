import { create } from 'zustand';
import type { WechatCapability, WechatUser } from '../../shared/types';
import { platformAuthApi } from '../lib/platformAuthApi';
import { clearPlatformToken, getPlatformToken, setPlatformToken } from '../lib/platformSession';
import { workbenchApi } from '../lib/workbenchApi';

export interface AccountUser {
  userId?: number | null;
  openid?: string;
  nickname: string;
  avatar: string;
  username?: string;
  root?: boolean;
  roleNames?: string[];
  /** 登录来源：开放平台账号或微信扫码 */
  source?: 'platform' | 'wechat';
}

interface AuthState {
  user: AccountUser | null;
  qr: WechatCapability;
  draft: WechatCapability;
  refreshAuth: () => Promise<void>;
  completeWechatLogin: (user: WechatUser) => void;
  completePlatformLogin: (token: string) => Promise<AccountUser>;
  updateUser: (patch: Partial<AccountUser>) => void;
  logout: () => Promise<void>;
}

const EMPTY_CAPABILITY: WechatCapability = { configured: false, appId: '' };

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  qr: EMPTY_CAPABILITY,
  draft: EMPTY_CAPABILITY,

  refreshAuth: async () => {
    const status = await workbenchApi.authStatus().catch(() => null);
    let user: AccountUser | null = status?.user
      ? { ...status.user, source: 'wechat' }
      : null;

    if (getPlatformToken()) {
      try {
        const platformUser = await platformAuthApi.getCurrentUser();
        user = { ...platformUser, source: 'platform' };
      } catch {
        // 网络异常保留 Token；401 已由客户端清理，此时回退到微信会话状态。
        if (!getPlatformToken()) {
          user = status?.user ? { ...status.user, source: 'wechat' } : null;
        }
      }
    }

    set((state) => ({
      user,
      qr: status?.qr ?? state.qr,
      draft: status?.draft ?? state.draft
    }));
  },

  completeWechatLogin: (user) => {
    clearPlatformToken();
    set({ user: { nickname: user.nickname, avatar: user.avatar, openid: user.openid, source: 'wechat' } });
  },

  completePlatformLogin: async (token) => {
    setPlatformToken(token);
    try {
      const platformUser = await platformAuthApi.getCurrentUser();
      await workbenchApi.logout().catch(() => undefined);
      const user: AccountUser = { ...platformUser, source: 'platform' };
      set({ user });
      return user;
    } catch (cause) {
      clearPlatformToken();
      set({ user: null });
      throw cause;
    }
  },

  updateUser: (patch) => {
    set((state) => (state.user ? { user: { ...state.user, ...patch } } : state));
  },

  logout: async () => {
    const tasks: Array<Promise<unknown>> = [workbenchApi.logout()];
    if (getPlatformToken()) tasks.push(platformAuthApi.logout());
    const results = await Promise.allSettled(tasks);
    clearPlatformToken();
    set({ user: null });

    const failed = results.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
  }
}));
