import { useEffect, useRef, useState } from 'react';
import type { AccountUser } from '../stores/authStore';
import { Dialog } from './Dialog';
import { IconLogout, IconSettings, IconUser } from './icons';
import { ProfileDialog } from './ProfileDialog';
import { UserAvatar } from './UserAvatar';

interface AccountMenuProps {
  user: AccountUser;
  onOpenSettings: () => void;
  onLogout: () => void;
}

/** 右上角账号区：头像 + 昵称下拉，含个人资料、设置与退出登录。 */
export function AccountMenu({ user, onOpenSettings, onLogout }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const subtitle = user.source === 'wechat'
    ? '微信登录'
    : user.username
      ? `账号 ${user.username}`
      : '已登录';

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        type="button"
        className={`avatar-trigger${open ? ' is-open' : ''}`}
        title={`已登录：${user.nickname}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <UserAvatar name={user.nickname} src={user.avatar} size={30} />
      </button>

      {open ? (
        <div className="account-dropdown" role="menu">
          <div className="account-dropdown-head">
            <strong>{user.nickname}</strong>
            <span>{subtitle}</span>
          </div>

          <button
            type="button"
            className="account-dropdown-item"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setProfileOpen(true);
            }}
          >
            <IconUser width={14} height={14} />
            个人资料
          </button>

          <button
            type="button"
            className="account-dropdown-item"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
          >
            <IconSettings width={14} height={14} />
            设置
          </button>

          <span className="account-dropdown-sep" aria-hidden="true" />

          <button
            type="button"
            className="account-dropdown-item is-danger"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setLogoutOpen(true);
            }}
          >
            <IconLogout width={14} height={14} />
            退出登录
          </button>
        </div>
      ) : null}

      {profileOpen ? <ProfileDialog user={user} onClose={() => setProfileOpen(false)} /> : null}

      {logoutOpen ? (
        <Dialog
          title="退出登录"
          description="退出后仍可继续本地排版，云端能力需要重新登录。"
          width={380}
          onClose={() => setLogoutOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setLogoutOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setLogoutOpen(false);
                  onLogout();
                }}
              >
                退出登录
              </button>
            </>
          }
        >
          <p className="confirm-text">确定要退出当前账号吗？</p>
        </Dialog>
      ) : null}
    </div>
  );
}

