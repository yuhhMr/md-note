import { useState, type FormEvent } from 'react';
import { PASSWORD_HINT, validateConfirmPassword, validateNewPassword } from '../lib/passwordRules';
import { platformUserApi } from '../lib/platformUserApi';
import { Dialog } from './Dialog';
import { IconLock } from './icons';
import { TextField } from './TextField';

interface ResetPasswordDialogProps {
  userId: number;
  onClose: () => void;
}

type ResetField = 'newPassword' | 'confirmPassword';

/** 重置密码：与修改密码共用 8–32 位 + 字母数字组合校验，失焦即提示。 */
export function ResetPasswordDialog({ userId, onClose }: ResetPasswordDialogProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Partial<Record<ResetField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const validateField = (field: ResetField, value: string, nextPassword = newPassword): string =>
    field === 'newPassword' ? validateNewPassword(value) : validateConfirmPassword(value, nextPassword);

  const changeValue = (field: ResetField, value: string) => {
    if (field === 'newPassword') setNewPassword(value);
    else setConfirmPassword(value);

    if (errors[field]) {
      const nextPassword = field === 'newPassword' ? value : newPassword;
      setErrors((current) => ({ ...current, [field]: validateField(field, value, nextPassword) }));
    }
  };

  const blurField = (field: ResetField) => {
    const value = field === 'newPassword' ? newPassword : confirmPassword;
    setErrors((current) => ({ ...current, [field]: validateField(field, value) }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();

    const nextErrors: Partial<Record<ResetField, string>> = {
      newPassword: validateNewPassword(newPassword),
      confirmPassword: validateConfirmPassword(confirmPassword, newPassword)
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSaving(true);
    try {
      await platformUserApi.resetPassword(userId, newPassword);
      setDone(true);
    } catch (cause) {
      setErrors({
        newPassword: cause instanceof Error && cause.message ? cause.message : '重置密码失败，请稍后重试。'
      });
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <Dialog
        title="重置密码"
        titleIcon={<IconLock width={17} height={17} />}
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
      titleIcon={<IconLock width={17} height={17} />}
      description={PASSWORD_HINT}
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
          error={errors.newPassword}
          reserveErrorSpace
          onChange={(value) => changeValue('newPassword', value)}
          onBlur={() => blurField('newPassword')}
        />
        <TextField
          label="确认新密码"
          type="password"
          value={confirmPassword}
          autoComplete="new-password"
          maxLength={32}
          icon={<IconLock width={14} height={14} />}
          error={errors.confirmPassword}
          reserveErrorSpace
          onChange={(value) => changeValue('confirmPassword', value)}
          onBlur={() => blurField('confirmPassword')}
        />
      </form>
    </Dialog>
  );
}
