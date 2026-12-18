import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { QrLoginTicket } from '../../shared/types';
import { HttpRequestError } from '../lib/httpClient';
import { platformAuthApi, type CaptchaImage } from '../lib/platformAuthApi';
import { workbenchApi } from '../lib/workbenchApi';
import { useAuthStore, type AccountUser } from '../stores/authStore';
import { Dialog } from './Dialog';
import { TextField } from './TextField';
import { IconCheck, IconClose, IconHelp, IconLock, IconRefresh, IconShield, IconUser, IconWechat } from './icons';

interface LoginDialogProps {
  onClose: () => void;
  onLoggedIn: (user: AccountUser) => void;
}

interface LoginMessage {
  type?: string;
  code?: string;
  state?: string;
  error?: string;
}

type QrViewStatus = 'idle' | 'loading' | 'waiting' | 'confirming' | 'expired' | 'error';
type LoginMethod = 'wechat' | 'password';

const REGISTER_URL = import.meta.env.VITE_XW_PLATFORM_WEB_URL || 'http://localhost:5173/login';
const HELP_URL = 'https://github.com/yuhhMr/md-note#readme';

export function LoginDialog({ onClose, onLoggedIn }: LoginDialogProps) {
  const [method, setMethod] = useState<LoginMethod>('wechat');
  const [agreed, setAgreed] = useState(false);

  return (
    <Dialog title="登录墨笺" width={400} bare onClose={onClose}>
      <div className="login-tabs" role="tablist" aria-label="登录方式">
        <button
          type="button"
          role="tab"
          aria-selected={method === 'wechat'}
          className={method === 'wechat' ? 'is-active' : ''}
          onClick={() => setMethod('wechat')}
        >
          <IconWechat width={15} height={15} />
          微信扫码
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={method === 'password'}
          className={method === 'password' ? 'is-active' : ''}
          onClick={() => setMethod('password')}
        >
          <IconUser width={15} height={15} />
          账号登录
        </button>
      </div>

      <div className="login-stage">
        {method === 'wechat' ? (
          <WechatLoginPanel agreed={agreed} onClose={onClose} onLoggedIn={onLoggedIn} />
        ) : (
          <PasswordLoginPanel agreed={agreed} onClose={onClose} onLoggedIn={onLoggedIn} />
        )}
      </div>

      <div className="login-foot">
        <label className="login-agreement">
          <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
          <span>我已阅读并同意《用户服务协议》和《隐私政策》</span>
        </label>
        <a className="login-help" href={HELP_URL} target="_blank" rel="noreferrer">
          <IconHelp width={13} height={13} />
          帮助中心
        </a>
      </div>
    </Dialog>
  );
}

interface LoginPanelProps extends LoginDialogProps {
  agreed: boolean;
}

function WechatLoginPanel({ agreed, onClose, onLoggedIn }: LoginPanelProps) {
  const qr = useAuthStore((state) => state.qr);
  const completeWechatLogin = useAuthStore((state) => state.completeWechatLogin);
  const [ticket, setTicket] = useState<QrLoginTicket | null>(null);
  const [status, setStatus] = useState<QrViewStatus>('idle');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const completingRef = useRef(false);
  const ticketRef = useRef(ticket);
  ticketRef.current = ticket;
  const configured = qr.configured;

  useEffect(() => {
    completingRef.current = false;
    if (!configured || !agreed) {
      setTicket(null);
      setError('');
      setStatus('idle');
      return;
    }

    let cancelled = false;
    setTicket(null);
    setError('');
    setStatus('loading');

    workbenchApi
      .createQrLoginTicket()
      .then((result) => {
        if (cancelled) return;
        setTicket(result);
        setStatus('waiting');
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(messageOf(cause));
        setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [agreed, attempt, configured]);

  useEffect(() => {
    if (!ticket) return;
    const timer = window.setTimeout(() => {
      if (completingRef.current) return;
      setStatus('expired');
      setError('二维码已超过有效时间，请刷新后重新扫码。');
    }, ticket.expiresIn * 1000);
    return () => window.clearTimeout(timer);
  }, [ticket]);

  useEffect(() => {
    const onMessage = (event: MessageEvent<LoginMessage>) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.type !== 'mdnote-wechat-login') return;
      const currentTicket = ticketRef.current;
      if (!currentTicket || data.state !== currentTicket.state || completingRef.current) return;

      if (data.error || !data.code) {
        setError(data.error || '微信没有返回授权 code，请重新扫码。');
        setStatus('error');
        return;
      }

      completingRef.current = true;
      setStatus('confirming');
      setError('');

      workbenchApi
        .login({ code: data.code, state: currentTicket.state })
        .then(({ user }) => {
          completeWechatLogin(user);
          onLoggedIn(user);
          onClose();
        })
        .catch((cause: unknown) => {
          completingRef.current = false;
          setError(messageOf(cause));
          setStatus('error');
        });
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [completeWechatLogin, onClose, onLoggedIn]);

  if (!configured) {
    // 微信开放平台凭证尚未配置时展示静态演示二维码，仅用于界面预览。
    return (
      <div className="login-panel">
        <div className="login-qr-shell">
          <div className="login-qr-demo">
            <DemoQrCode />
            <span className="login-qr-demo-badge">
              <IconWechat width={22} height={22} />
            </span>
          </div>
        </div>
        <div className="login-status" aria-live="polite">
          <span className="login-status-line">
            <i className="login-waiting-dot" />
            等待扫码
          </span>
          <p>二维码 5 分钟内有效</p>
        </div>
      </div>
    );
  }

  const refresh = () => setAttempt((value) => value + 1);

  return (
    <div className="login-panel">
      <div className="login-qr-shell">
        {ticket && status !== 'loading' && status !== 'error' ? (
          <iframe
            key={`${ticket.state}-${attempt}`}
            className={`login-qr-frame ${status === 'expired' ? 'is-expired' : ''}`}
            src={ticket.url}
            title="微信扫码登录"
            scrolling="no"
            sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation"
          />
        ) : (
          <div className="login-qr-placeholder">
            {status === 'loading' ? (
              <>
                <span className="spinner" />
                <span>正在生成二维码…</span>
              </>
            ) : (
              <>
                <IconWechat width={34} height={34} />
                <span>{status === 'error' ? '二维码暂时不可用' : '勾选下方协议后加载二维码'}</span>
              </>
            )}
          </div>
        )}

        {status === 'confirming' ? (
          <div className="login-qr-overlay">
            <span className="login-check"><IconCheck width={30} height={30} /></span>
            <strong>微信授权成功</strong>
            <span>正在完成登录，请稍候</span>
          </div>
        ) : null}

        {status === 'expired' || status === 'error' ? (
          <div className="login-qr-overlay">
            <strong>{status === 'expired' ? '二维码已失效' : '暂时无法完成登录'}</strong>
            <span>请刷新二维码后重新扫码</span>
            <button type="button" className="login-refresh" onClick={refresh}>
              <IconRefresh width={14} height={14} />
              刷新二维码
            </button>
          </div>
        ) : null}
      </div>

      <div className="login-status" aria-live="polite">
        {status === 'waiting' ? (
          <>
            <span className="login-status-line">
              <i className="login-waiting-dot" />
              等待扫码
            </span>
            <p>二维码 {ticket ? Math.round(ticket.expiresIn / 60) : 5} 分钟内有效，微信登录同样解锁更多能力</p>
          </>
        ) : status === 'confirming' ? (
          <>
            <span className="login-status-line">
              <i className="login-waiting-dot" />
              已扫码
            </span>
            <p>请在手机上确认登录</p>
          </>
        ) : status === 'loading' ? (
          <p>正在生成登录二维码</p>
        ) : status === 'expired' ? (
          <p>二维码已失效，刷新后可重新扫码</p>
        ) : status === 'error' ? (
          <p className="login-status-error">{error || '请稍后刷新二维码重试'}</p>
        ) : (
          <p>使用微信扫描二维码，在手机上确认登录</p>
        )}
      </div>
    </div>
  );
}

function PasswordLoginPanel({ agreed, onClose, onLoggedIn }: LoginPanelProps) {
  const completePlatformLogin = useAuthStore((state) => state.completePlatformLogin);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [captcha, setCaptcha] = useState<CaptchaImage | null>(null);
  const [loadingCaptcha, setLoadingCaptcha] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [captchaError, setCaptchaError] = useState('');
  const [errors, setErrors] = useState<LoginFormErrors>({});

  const refreshCaptcha = useCallback(async () => {
    setLoadingCaptcha(true);
    setCaptchaCode('');
    setCaptchaError('');
    try {
      setCaptcha(await platformAuthApi.getCaptcha());
    } catch {
      setCaptcha(null);
      setCaptchaError('验证码加载失败，点击图片重新获取');
    } finally {
      setLoadingCaptcha(false);
    }
  }, []);

  useEffect(() => {
    void refreshCaptcha();
  }, [refreshCaptcha]);

  const revalidate = (field: keyof LoginFormErrors) => {
    const next = validateLoginForm({ username, password, captchaCode });
    setErrors((current) => ({ ...current, [field]: next[field] }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validateLoginForm({ username, password, captchaCode });
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) return;
    if (!agreed) {
      setLoginError('请先阅读并同意用户服务协议与隐私政策。');
      return;
    }
    if (!captcha) {
      setCaptchaError('验证码加载失败，点击图片重新获取');
      return;
    }

    setSubmitting(true);
    setLoginError('');
    try {
      const token = await platformAuthApi.login({
        username: username.trim(),
        password,
        captchaCode: captchaCode.trim(),
        captchaUuid: captcha.uuid
      });
      const user = await completePlatformLogin(token);
      onLoggedIn(user);
      onClose();
    } catch (cause) {
      setLoginError(platformErrorMessage(cause));
      await refreshCaptcha();
    } finally {
      setSubmitting(false);
    }
  };

  const captchaSrc = captcha
    ? /^(data:|https?:)/.test(captcha.img)
      ? captcha.img
      : `data:image/gif;base64,${captcha.img}`
    : '';

  return (
    <div className="login-panel">
      <p className="login-subtitle">使用开放平台账号登录，解锁更多工作台能力</p>

      <form className="password-login-form" onSubmit={submit} noValidate>
        <TextField
          label="账号"
          value={username}
          autoComplete="username"
          placeholder="开放平台账号"
          maxLength={32}
          error={errors.username}
          reserveErrorSpace
          icon={<IconUser width={14} height={14} />}
          onChange={(value) => {
            setUsername(value);
            setErrors((current) => ({ ...current, username: undefined }));
          }}
          onBlur={() => revalidate('username')}
        />

        <TextField
          label="密码"
          type="password"
          value={password}
          autoComplete="current-password"
          placeholder="登录密码"
          maxLength={32}
          error={errors.password}
          reserveErrorSpace
          icon={<IconLock width={14} height={14} />}
          onChange={(value) => {
            setPassword(value);
            setErrors((current) => ({ ...current, password: undefined }));
          }}
          onBlur={() => revalidate('password')}
        />

        <label className="form-field">
          <span className="form-label">验证码</span>
          <span className="captcha-row">
            <span className={`text-field-control has-icon${captchaCode ? ' has-actions' : ''}`}>
              <span className="text-field-icon">
                <IconShield width={14} height={14} />
              </span>
              <input
                className="input"
                value={captchaCode}
                autoComplete="one-time-code"
                placeholder="输入验证码"
                maxLength={4}
                onChange={(event) => {
                  setCaptchaCode(event.target.value);
                  setErrors((current) => ({ ...current, captchaCode: undefined }));
                }}
                onBlur={() => revalidate('captchaCode')}
              />
              {captchaCode ? (
                <span className="text-field-actions">
                  <button
                    type="button"
                    className="text-field-action"
                    aria-label="清空验证码"
                    tabIndex={-1}
                    onClick={() => setCaptchaCode('')}
                  >
                    <IconClose width={12} height={12} />
                  </button>
                </span>
              ) : null}
            </span>
            <button
              type="button"
              className="captcha-button"
              title="刷新验证码"
              onClick={() => void refreshCaptcha()}
              disabled={loadingCaptcha}
            >
              {captchaSrc ? <img src={captchaSrc} alt="图形验证码" /> : <IconRefresh width={16} height={16} />}
            </button>
          </span>
          <span className="text-field-error" aria-live="polite">{errors.captchaCode ?? ''}</span>
        </label>

        <div className="login-tips">
          {captchaError ? <p className="login-tip is-muted">{captchaError}</p> : null}
          {loginError ? <p className="login-tip" role="alert">{loginError}</p> : null}
        </div>

        <button
          type="submit"
          className="btn btn-primary password-login-submit"
          disabled={submitting || loadingCaptcha || !captcha}
        >
          {submitting ? '正在登录…' : '登录'}
        </button>

        <p className="password-register">
          还没有开放平台账号？
          <a href={REGISTER_URL} target="_blank" rel="noreferrer">立即注册</a>
        </p>
      </form>
    </div>
  );
}

interface LoginFormErrors {
  username?: string;
  password?: string;
  captchaCode?: string;
}

function validateLoginForm(values: {
  username: string;
  password: string;
  captchaCode: string;
}): LoginFormErrors {
  const errors: LoginFormErrors = {};

  if (!values.username.trim()) errors.username = '请输入账号';
  if (!values.password) errors.password = '请输入密码';
  if (!values.captchaCode.trim()) errors.captchaCode = '请输入验证码';

  return errors;
}

function messageOf(cause: unknown): string {
  return cause instanceof Error && cause.message ? cause.message : String(cause);
}

/** 静态演示二维码：微信开放平台凭证未配置时用于界面预览。 */
function DemoQrCode() {
  const size = 21;
  const cells: Array<{ x: number; y: number }> = [];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const inFinder = (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
      if (inFinder) continue;
      if ((x * 5 + y * 7 + x * y) % 9 < 4) cells.push({ x, y });
    }
  }

  return (
    <svg className="login-qr-demo-svg" viewBox="0 0 21 21" aria-hidden="true">
      {cells.map((cell) => (
        <rect key={`${cell.x}-${cell.y}`} x={cell.x} y={cell.y} width={1} height={1} rx={0.18} />
      ))}
      {[[0, 0], [14, 0], [0, 14]].map(([x, y]) => (
        <g key={`finder-${x}-${y}`}>
          <rect x={x + 0.5} y={y + 0.5} width={6} height={6} fill="none" stroke="currentColor" strokeWidth={1} />
          <rect x={x + 2} y={y + 2} width={3} height={3} />
        </g>
      ))}
      <g>
        <rect x={14.5} y={14.5} width={5.5} height={5.5} fill="none" stroke="currentColor" strokeWidth={1} />
        <rect x={16.2} y={16.2} width={2.1} height={2.1} />
      </g>
    </svg>
  );
}

function platformErrorMessage(cause: unknown): string {
  if (cause instanceof HttpRequestError) {
    if (cause.status === undefined) return '开放平台服务暂时无法连接，请稍后重试。';
    if (cause.status >= 500) return '开放平台服务暂时不可用，请稍后重试。';
  }
  return messageOf(cause) || '登录失败，请稍后重试。';
}
