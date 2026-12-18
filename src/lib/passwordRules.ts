/** 与玄武新建用户规则对齐：8–32 位，且必须包含字母和数字。 */
export const PASSWORD_HINT = '密码须为 8–32 位，且包含字母和数字。';

export function validateNewPassword(value: string): string {
  if (!value) return '请输入新密码。';
  if (value.length < 8 || value.length > 32) return '密码长度须为 8–32 位。';
  if (!/[a-zA-Z]/.test(value) || !/\d/.test(value)) return '密码必须包含字母和数字。';
  return '';
}

export function validateConfirmPassword(value: string, newPassword: string): string {
  if (!value) return '请再次输入新密码。';
  if (value !== newPassword) return '两次输入的新密码不一致。';
  return '';
}
