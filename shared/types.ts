/** 前后端共享的接口契约与主题元信息。 */

export type Platform = 'wechat' | 'zhihu';

/** 工作台视图：双栏对照 / 专注写入 / 仅预览。 */
export type ViewMode = 'split' | 'focus' | 'preview';

export interface ThemeInfo {
  id: string;
  name: string;
  description: string;
  /** 主题主色，用于选中态、引用块图标等 UI 装饰 */
  accent: string;
  group: 'basic' | 'academic';
  /** 预览列表里展示的底色 */
  surface: string;
  /** 界面联动时使用的明暗自变量：纸感浅色 / 墨夜深色 */
  scheme: 'paper' | 'dark';
}

export interface ConvertRequest {
  markdown: string;
  theme?: string;
  platform?: Platform;
  /** mermaid 源码 hash → PNG data URI，由浏览器渲染后回传（服务端无 DOM） */
  mermaid?: Record<string, string>;
  /** 代码块/表格使用横向滚动容器（公众号粘贴路径需要） */
  scrollWrappers?: boolean;
}

export interface ConvertResponse {
  html: string;
  title: string;
}

export interface QrLoginTicket {
  url: string;
  state: string;
  expiresIn: number;
}

export interface WechatUser {
  openid: string;
  nickname: string;
  avatar: string;
}

export interface WechatCapability {
  configured: boolean;
  appId: string;
}

export interface AuthStatus {
  qr: WechatCapability;
  draft: WechatCapability;
  user: WechatUser | null;
}

/** 墨笺 Node 服务提供的能力；账号密码认证由 xw-platform 独立负责。 */
export interface WorkbenchCapabilities {
  draft: WechatCapability;
}

export interface PublishRequest {
  markdown: string;
  theme?: string;
  mermaid?: Record<string, string>;
  title: string;
  author?: string;
  digest?: string;
  /** 创建草稿后立即群发 */
  publish?: boolean;
}

export interface PublishResponse {
  mediaId: string;
  /** 草稿箱编辑链接 */
  draftUrl: string;
  uploadedImages: number;
}

export interface DraftItem {
  mediaId: string;
  title: string;
  digest: string;
  updateTime: number;
  cover: string;
  url: string;
}

export interface ApiError {
  error: string;
  code?: string;
}
