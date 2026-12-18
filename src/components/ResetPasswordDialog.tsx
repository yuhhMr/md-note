import { useState, type FormEvent } from 'react';
import { platformUserApi } from '../lib/platformUserApi';
import { Dialog } from './Dialog';
import { IconLock } from './icons';
import { TextField } from './TextField';

interface ResetPasswordDialogProps {
  userId: number;
  onClose: () => void;
}

/** 重置密码：直接设置新密码，对接玄武 `PUT /system/user/{id}/password/reset`。 */
export function ResetPasswordDialog({ userId, onClose }: ResetPasswordDialogProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 6) {
      setError('新密码至少 6 位。');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致。');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await platformUserApi.resetPassword(userId, newPassword);
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : '重置密码失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <Dialog
        title="重置密码"
        width={400}
        onClose={onClose}
        footer={
          <button type="button" className="btn btn-primary" onClick={onClose}>
            知道了
          </button>
        }
      >
        <p className="confirm-text">密码已重置，下次登录请使用新密码。</p>
      </Dialog>
    );
  }

  return (
    <Dialog
      title="重置密码"
      description="为当前账号设置新密码，无需输入旧密码。"
      width={420}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary" onClick={(event) => void submit(event)} disabled={saving}>
            {saving ? '提交中…' : '确认重置'}
          </button>
        </>
      }
    >
      <form className="password-login-form" onSubmit={submit} noValidate>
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
