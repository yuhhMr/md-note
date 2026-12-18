import type { ThemeInfo } from '../../shared/types';
import type { AccountUser } from '../stores/authStore';
import { AccountMenu } from './AccountMenu';
import { IconPanelLeft, IconUser } from './icons';
import { NoticeMenu } from './NoticeMenu';
import { ThemeSwitcher } from './ThemeSwitcher';

interface HeaderProps {
  themes: ThemeInfo[];
  themeId: string;
  follow: boolean;
  user: AccountUser | null;
  sidebarOpen: boolean;
  onThemeChange: (id: string) => void;
  onToggleFollow: (follow: boolean) => void;
  onToggleSidebar: () => void;
  onOpenLogin: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function Header({
  themes,
  themeId,
  follow,
  user,
  sidebarOpen,
  onThemeChange,
  onToggleFollow,
  onToggleSidebar,
  onOpenLogin,
  onOpenSettings,
  onLogout
}: HeaderProps) {
  return (
    <header className="app-bar">
      <button
        type="button"
        className={`bar-icon-btn sidebar-toggle-btn${sidebarOpen ? ' is-active' : ''}`}
        title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
        aria-pressed={sidebarOpen}
        onClick={onToggleSidebar}
      >
        <IconPanelLeft width={16} height={16} />
      </button>

      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          墨
        </span>
        <span className="brand-text">
          <strong>墨笺</strong>
        </span>
      </div>

      <span className="bar-divider" aria-hidden="true" />

      <ThemeSwitcher
        themes={themes}
        value={themeId}
        follow={follow}
        onChange={onThemeChange}
        onToggleFollow={onToggleFollow}
      />

      <div className="bar-spacer" />

      {user ? (
        <div className="account-area">
          <NoticeMenu />
          <AccountMenu user={user} onOpenSettings={onOpenSettings} onLogout={onLogout} />
        </div>
      ) : (
        <button type="button" className="btn btn-account" onClick={onOpenLogin} title="登录墨笺账号，解锁更多 API 能力">
          <span className="account-avatar" aria-hidden="true">
            <IconUser width={13} height={13} />
          </span>
          <span>登录</span>
        </button>
      )}
    </header>
  );
}
