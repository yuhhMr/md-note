import { useEffect, useState } from 'react';
import { platformUserApi, type PlatformProfile } from '../lib/platformUserApi';
import { useAuthStore, type AccountUser } from '../stores/authStore';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { Dialog } from './Dialog';
import { IconUser } from './icons';
import { TextField } from './TextField';
import { UserAvatar } from './UserAvatar';

interface ProfileDialogProps {
  user: AccountUser;
  onClose: () => void;
}

type Tip = { type: 'ok' | 'error'; text: string } | null;

/** 个人资料：头像上传、昵称/邮箱/手机修改、修改密码入口。 */
export function ProfileDialog({ user, onClose }: ProfileDialogProps) {
  const updateUser = useAuthStore((state) => state.updateUser);
  const [profile, setProfile] = useState<PlatformProfile | null>(null);
  const [loading, setLoading] = useState(Boolean(user.userId));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [tip, setTip] = useState<Tip>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const editable = Boolean(user.userId);

  useEffect(() => {
    if (!user.userId) return;
    platformUserApi
      .getProfile(user.userId)
      .then(setProfile)
      .catch((cause: unknown) => setTip({ type: 'error', text: messageOf(cause) }))
      .finally(() => setLoading(false));
  }, [user.userId]);

  const patchProfile = (patch: Partial<PlatformProfile>) => {
    setProfile((current) => (current ? { ...current, ...patch } : current));
    setTip(null);
  };

  const uploadAvatar = async (file: File) => {
    if (!profile) {
      setTip({ type: 'error', text: '资料尚未加载，暂时无法更新头像。' });
      return;
    }
    if (!file.type.startsWith('image/')) {
      setTip({ type: 'error', text: '请选择图片文件（png / jpg / webp）。' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setTip({ type: 'error', text: '头像大小不能超过 2MB。' });
      return;
    }

    setUploading(true);
    setTip(null);
    try {
      const path = await platformUserApi.uploadAvatar(file);
      await platformUserApi.updateProfile({ ...profile, avatar: path });
      patchProfile({ avatar: path });
      updateUser({ avatar: path });
      setTip({ type: 'ok', text: '头像已更新。' });
    } catch (cause) {
      setTip({ type: 'error', text: messageOf(cause) });
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!profile) return;
    const nickname = profile.nickname.trim();
    if (!nickname) {
      setTip({ type: 'error', text: '昵称不能为空。' });
      return;
    }
    if (profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
      setTip({ type: 'error', text: '邮箱格式不正确。' });
      return;
    }

    setSaving(true);
    setTip(null);
    try {
      await platformUserApi.updateProfile({ ...profile, nickname });
      patchProfile({ nickname });
      updateUser({ nickname });
      setTip({ type: 'ok', text: '资料已保存。' });
    } catch (cause) {
      setTip({ type: 'error', text: messageOf(cause) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog
        title="个人资料"
        titleIcon={<IconUser width={17} height={17} />}
        width={440}
        onClose={onClose}
        footer={
          editable ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPasswordOpen(true)}>
                修改密码
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving || !profile}>
                {saving ? '保存中…' : '保存修改'}
              </button>
            </>
          ) : undefined
        }
      >
        <div className="profile-hero">
          <UserAvatar name={profile?.nickname || user.nickname} src={profile?.avatar ?? user.avatar} size={76} />
          {profile?.username || user.username ? (
            <span className="profile-username">@{profile?.username ?? user.username}</span>
          ) : null}
          {editable ? (
            <label className={`profile-upload${uploading ? ' is-busy' : ''}`}>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploading || !profile}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void uploadAvatar(file);
                }}
              />
              {uploading ? '上传中…' : '更换头像'}
            </label>
          ) : (
            <span className="profile-upload-note">微信登录用户暂不支持在线修改资料</span>
          )}
        </div>

        {loading ? (
          <p className="profile-loading">正在加载资料…</p>
        ) : editable && profile ? (
          <div className="profile-form">
            <TextField
              label="昵称"
              value={profile.nickname}
              maxLength={20}
              onChange={(nickname) => patchProfile({ nickname })}
            />
            <TextField
              label="邮箱"
              value={profile.email}
              maxLength={64}
              placeholder="未设置"
              onChange={(email) => patchProfile({ email })}
            />
            <TextField
              label="手机号"
              value={profile.phone}
              maxLength={20}
              placeholder="未设置"
              onChange={(phone) => patchProfile({ phone })}
            />
          </div>
        ) : (
          <dl className="profile-meta">
            <div>
              <dt>昵称</dt>
              <dd>{user.nickname}</dd>
            </div>
            <div>
              <dt>登录方式</dt>
              <dd>{user.source === 'wechat' ? '微信扫码' : '开放平台账号'}</dd>
            </div>
          </dl>
        )}

        {tip ? <p className={`profile-tip is-${tip.type}`}>{tip.text}</p> : null}
      </Dialog>

      {passwordOpen && user.userId ? (
        <ChangePasswordDialog userId={user.userId} onClose={() => setPasswordOpen(false)} />
      ) : null}
    </>
  );
}

function messageOf(cause: unknown): string {
  return cause instanceof Error && cause.message ? cause.message : String(cause);
}
