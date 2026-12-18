import { useState } from 'react';
import type { ReactNode } from 'react';
import { IconClose, IconEye, IconEyeOff, IconHelp } from './icons';

interface TextFieldProps {
  label: string;
  labelHint?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  type?: 'text' | 'password';
  placeholder?: string;
  autoComplete?: string;
  maxLength?: number;
  error?: string;
  icon?: ReactNode;
  /** 无错误时也预留错误行高度，避免校验提示出现时撑动布局。 */
  reserveErrorSpace?: boolean;
}

/**
 * 带清除与密码可见切换的登录输入框：
 * 有内容时显示清除按钮，密码类型额外提供明暗文切换。
 */
export function TextField({
  label,
  labelHint,
  value,
  onChange,
  onBlur,
  type = 'text',
  placeholder,
  autoComplete,
  maxLength = 64,
  error,
  icon,
  reserveErrorSpace = false
}: TextFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  const showClear = value.length > 0;
  const showActions = showClear || isPassword;

  return (
    <label className={`text-field${error ? ' is-invalid' : ''}`}>
      <span className={`form-label${labelHint ? ' has-help' : ''}`}>
        {label}
        {labelHint ? (
          <span className="field-help has-tooltip" data-tooltip={labelHint} tabIndex={0} aria-label={labelHint}>
            <IconHelp width={12} height={12} />
          </span>
        ) : null}
      </span>
      <span
        className={`text-field-control${icon ? ' has-icon' : ''}${showActions ? ' has-actions' : ''}`}
      >
        {icon ? <span className="text-field-icon">{icon}</span> : null}
        <input
          className="input"
          type={isPassword && revealed ? 'text' : type}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
        />
        {showActions ? (
          <span className="text-field-actions">
            {showClear ? (
              <button
                type="button"
                className="text-field-action"
                aria-label="清空"
                tabIndex={-1}
                onClick={() => onChange('')}
              >
                <IconClose width={12} height={12} />
              </button>
            ) : null}
            {isPassword ? (
              <button
                type="button"
                className="text-field-action"
                aria-label={revealed ? '隐藏密码' : '显示密码'}
                tabIndex={-1}
                onClick={() => setRevealed((current) => !current)}
              >
                {revealed ? <IconEyeOff width={14} height={14} /> : <IconEye width={14} height={14} />}
              </button>
            ) : null}
          </span>
        ) : null}
      </span>
      {error || reserveErrorSpace ? (
        <span className="text-field-error" aria-live="polite">
          {error ?? ''}
        </span>
      ) : null}
    </label>
  );
}
