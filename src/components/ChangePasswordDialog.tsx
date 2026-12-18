import { useState, type FormEvent } from 'react';
import { PASSWORD_HINT, validateConfirmPassword, validateNewPassword } from '../lib/passwordRules';
import { platformUserApi } from '../lib/platformUserApi';
import { Dialog } from './Dialog';
import { IconLock } from './icons';
import { TextField } from './TextField';

interface ChangePasswordDialogProps {
  userId: number;
  onClose: () => void;
}

type PasswordField = 'oldPassword' | 'newPassword' | 'confirmPassword';
type PasswordValues = Record<PasswordField, string>;

const INITIAL_VALUES: PasswordValues = {
  oldPassword: '',
  newPassword: '',
  confirmPassword: ''
};

/**
 * 修改密码：与玄武 profile.vue 一致，必填 + 6–32 位 + 两次一致，
 * 失焦即校验，提交时整体复核。
 */
export function ChangePasswordDialog({ userId, onClose }: ChangePasswordDialogProps) {
  const [values, setValues] = useState<PasswordValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<Partial<Record<PasswordField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const validateField = (field: PasswordField, value: string, all: PasswordValues): string => {
    // 旧密码可能是历史弱密码，只校验必填，不套用新密码强度。
    if (field === 'oldPassword') return value ? '' : '请输入当前密码。';
    if (field === 'newPassword') return validateNewPassword(value);
    return validateConfirmPassword(value, all.newPassword);
  };

  const changeValue = (field: PasswordField, value: string) => {
    const next = { ...values, [field]: value };
    setValues(next);
    if (errors[field]) {
      setErrors((current) => ({ ...current, [field]: validateField(field, value, next) }));
    }
  };

  const blurField = (field: PasswordField) => {
    setErrors((current) => ({ ...current, [field]: validateField(field, values[field], values) }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();

    const nextErrors: Partial<Record<PasswordField, string>> = {
      oldPassword: validateField('oldPassword', values.oldPassword, values),
      newPassword: validateField('newPassword', values.newPassword, values),
      confirmPassword: validateField('confirmPassword', values.confirmPassword, values)
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSaving(true);
    try {
      await platformUserApi.changePassword(userId, values.oldPassword, values.newPassword);
      setDone(true);
    } catch (cause) {
      setErrors({
        newPassword: cause instanceof Error && cause.message ? cause.message : '修改密码失败，请稍后重试。'
      });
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
      description={PASSWORD_HINT}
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
          value={values.oldPassword}
          autoComplete="current-password"
          icon={<IconLock width={14} height={14} />}
          maxLength={32}
          error={errors.oldPassword}
          reserveErrorSpace
          onChange={(value) => changeValue('oldPassword', value)}
          onBlur={() => blurField('oldPassword')}
        />
        <TextField
          label="新密码"
          type="password"
          value={values.newPassword}
          autoComplete="new-password"
          icon={<IconLock width={14} height={14} />}
          maxLength={32}
          error={errors.newPassword}
          reserveErrorSpace
          onChange={(value) => changeValue('newPassword', value)}
          onBlur={() => blurField('newPassword')}
        />
        <TextField
          label="确认新密码"
          type="password"
          value={values.confirmPassword}
          autoComplete="new-password"
          icon={<IconLock width={14} height={14} />}
          maxLength={32}
          error={errors.confirmPassword}
          reserveErrorSpace
          onChange={(value) => changeValue('confirmPassword', value)}
          onBlur={() => blurField('confirmPassword')}
        />
      </form>
    </Dialog>
  );
}
