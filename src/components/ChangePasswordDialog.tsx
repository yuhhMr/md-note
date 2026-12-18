import { useState, type FormEvent } from 'react';
import { platformUserApi } from '../lib/platformUserApi';
import { Dialog } from './Dialog';
import { IconLock } from './icons';
import { TextField } from './TextField';

interface ChangePasswordDialogProps {
  userId: number;
  onClose: () => void;
}

/** 修改密码：旧密码 + 新密码 + 确认，与玄武 `PUT /system/user/{id}/password` 对齐。 */
export function ChangePasswordDialog({ userId, onClose }: ChangePasswordDialogProps) {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!oldPassword) {
      setError('请输入当前密码。');
      return;
    }
    if (newPassword.length < 6) {
      setError('新密码至少 6 位。');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致。');
      return;
    }
    if (newPassword === oldPassword) {
      setError('新密码不能与当前密码相同。');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await platformUserApi.changePassword(userId, oldPassword, newPassword);
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : '修改密码失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <Dialog
        title="修改密码"
        width={400}
        onClose={onClose}
        footer={
          <button type="button" className="btn btn-primary" onClick={onClose}>
            知道了
          </button>
        }
      >
        <p className="confirm-text">密码已更新，下次登录请使用新密码。</p>
      </Dialog>
    );
  }

  return (
    <Dialog
      title="修改密码"
      description="为了账号安全，建议使用字母、数字与符号的组合。"
      width={420}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary" onClick={(event) => void submit(event)} disabled={saving}>
            {saving ? '提交中…' : '确认修改'}
          </button>
        </>
      }
    >
      <form className="password-login-form" onSubmit={submit} noValidate>
        <TextField
          label="当前密码"
          type="password"
          value={oldPassword}
          autoComplete="current-password"
          icon={<IconLock width={14} height={14} />}
          onChange={(value) => {
            setOldPassword(value);
            setError('');
          }}
        />
        <TextField
          label="新密码"
          type="password"
          value={newPassword}
          autoComplete="new-password"
          maxLength={32}
          icon={<IconLock width={14} height={14} />}
          onChange={(value) => {
            setNewPassword(value);
            setError('');
          }}
        />
        <TextField
          label="确认新密码"
          type="password"
          value={confirmPassword}
          autoComplete="new-password"
          maxLength={32}
          icon={<IconLock width={14} height={14} />}
          onChange={(value) => {
            setConfirmPassword(value);
            setError('');
          }}
        />
      </form>

      {error ? <p className="profile-tip is-error">{error}</p> : null}
    </Dialog>
  );
}
