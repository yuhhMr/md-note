import { create } from 'zustand';
import { platformNoticeApi, type PlatformNotice } from '../lib/platformNoticeApi';
import { getPlatformToken } from '../lib/platformSession';

const ENABLED_KEY = 'mdnote:notice-enabled';

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

interface NoticeState {
  enabled: boolean;
  unread: number;
  items: PlatformNotice[];
  loading: boolean;
  setEnabled: (enabled: boolean) => void;
  refresh: () => Promise<void>;
  loadList: () => Promise<void>;
  markRead: (id: number) => Promise<void>;
  markAllRead: () => Promise<void>;
  reset: () => void;
}

/** 开放平台消息通知：未读数轮询、面板列表与已读操作。 */
export const useNoticeStore = create<NoticeState>((set, get) => ({
  enabled: readEnabled(),
  unread: 0,
  items: [],
  loading: false,

  setEnabled: (enabled) => {
    try {
      localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0');
    } catch {
      // 隐私模式下写入失败不影响本次会话内的开关状态。
    }
    set((state) => ({
      enabled,
      unread: enabled ? state.unread : 0,
      items: enabled ? state.items : []
    }));
    if (enabled) void get().refresh();
  },

  refresh: async () => {
    if (!get().enabled || !getPlatformToken()) {
      set({ unread: 0 });
      return;
    }
    try {
      set({ unread: await platformNoticeApi.unreadCount() });
    } catch {
      // 无权限或网络异常时静默隐藏红点，不打扰写作。
      set({ unread: 0 });
    }
  },

  loadList: async () => {
    if (!get().enabled || !getPlatformToken()) return;
    set({ loading: true });
    try {
      const page = await platformNoticeApi.list();
      set({ items: page.records ?? [] });
    } catch {
      set({ items: [] });
    } finally {
      set({ loading: false });
    }
  },

  markRead: async (id) => {
    const target = get().items.find((item) => item.noticeId === id);
    if (!target || target.read) return;

    set((state) => ({
      items: state.items.map((item) => (item.noticeId === id ? { ...item, read: true } : item)),
      unread: Math.max(0, state.unread - 1)
    }));

    try {
      await platformNoticeApi.markRead(id);
    } catch {
      // 本地已标记，下次刷新会与后端对齐。
    }
  },

  markAllRead: async () => {
    set((state) => ({
      items: state.items.map((item) => ({ ...item, read: true })),
      unread: 0
    }));
    try {
      await platformNoticeApi.markAllRead();
    } catch {
      void get().refresh();
    }
  },

  reset: () => set({ unread: 0, items: [] })
}));
