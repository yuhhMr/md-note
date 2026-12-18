import type { ThemeInfo } from '../../shared/types';
import type { AccountUser } from '../stores/authStore';
import { IconUser } from './icons';
import { ThemeSwitcher } from './ThemeSwitcher';

interface HeaderProps {
  themes: ThemeInfo[];
  themeId: string;
  follow: boolean;
  user: AccountUser | null;
  onThemeChange: (id: string) => void;
  onToggleFollow: (follow: boolean) => void;
  onOpenLogin: () => void;
  onLogout: () => void;
}

export function Header({
  themes,
  themeId,
  follow,
  user,
  onThemeChange,
  onToggleFollow,
  onOpenLogin,
  onLogout
}: HeaderProps) {
  return (
    <header className="app-bar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          墨
        </span>
        <span className="brand-text">
          <strong>墨笺</strong>
          <em>一篇成稿，随处发表</em>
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
        <div className="user-chip" title={`已登录：${user.nickname}`}>
          {user.avatar ? (
            <img src={user.avatar} alt="" />
          ) : (
            <span className="avatar-fallback">{user.nickname.slice(0, 1)}</span>
          )}
          <span className="user-name">{user.nickname}</span>
          <button type="button" className="user-logout" onClick={onLogout}>
            退出
          </button>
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
