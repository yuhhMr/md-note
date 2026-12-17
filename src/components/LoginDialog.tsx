import { useEffect, useRef, useState } from 'react';
import type { AuthStatus, QrLoginTicket, WechatUser } from '../../shared/types';
import { workbenchApi } from '../lib/workbenchApi';
import { Dialog } from './Dialog';
import { IconCheck, IconRefresh, IconWechat } from './icons';

interface LoginDialogProps {
  auth: AuthStatus | null;
  onClose: () => void;
  onLoggedIn: (user: WechatUser) => void;
  onOpenSettings: () => void;
}

interface LoginMessage {
  type?: string;
  code?: string;
  state?: string;
  error?: string;
}

type QrViewStatus = 'idle' | 'loading' | 'waiting' | 'confirming' | 'expired' | 'error';

export function LoginDialog({ auth, onClose, onLoggedIn, onOpenSettings }: LoginDialogProps) {
  const [ticket, setTicket] = useState<QrLoginTicket | null>(null);
  const [status, setStatus] = useState<QrViewStatus>('idle');
  const [error, setError] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const completingRef = useRef(false);
  const configured = Boolean(auth?.qr.configured);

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
      .createQrLogin()
      .then((result) => {
        if (cancelled) return;
        setTicket(result);
        setStatus('waiting');
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [agreed, attempt, configured]);

  useEffect(() => {
    if (!ticket || status !== 'waiting') return;
    const timer = window.setTimeout(() => setStatus('expired'), ticket.expiresIn * 1000);
    return () => window.clearTimeout(timer);
  }, [status, ticket]);

  useEffect(() => {
    const onMessage = async (event: MessageEvent<LoginMessage>) => {
      if (event.origin !== window.location.origin || status !== 'waiting' || !ticket || completingRef.current) return;
      const data = event.data;
      if (!data || data.type !== 'mdnote-wechat-login' || data.state !== ticket.state) return;

      if (data.error) {
        setError(`微信返回错误：${data.error}`);
        return;
      }
      if (!data.code) {
        setError('回调缺少 code，请刷新二维码后重试');
        setStatus('error');
        return;
      }

      try {
        completingRef.current = true;
        setError('');
        setStatus('confirming');
        const result = await workbenchApi.login(data.code, ticket.state);
        onLoggedIn(result.user);
        onClose();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        // state 已在服务端消费，失败后必须生成新的二维码，不能重复提交。
        setStatus('error');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onClose, onLoggedIn, status, ticket]);

  const refresh = () => setAttempt((value) => value + 1);

  return (
    <Dialog title="微信扫码登录" width={400} onClose={onClose}>
      {configured ? (
        <div className="wechat-login">
          {error ? <div className="alert alert-error">{error}</div> : null}

          <div className="login-qr-shell">
            {ticket && status !== 'loading' && status !== 'error' ? (
              <iframe
                className={`login-qr-frame${status === 'expired' ? ' is-expired' : ''}`}
                src={ticket.url}
                title="微信登录二维码"
              />
            ) : (
              <div className="login-qr-placeholder">
                {status === 'loading' ? (
                  <>
                    <span className="spinner" />
                    <span>正在获取二维码…</span>
                  </>
                ) : (
                  <>
                    <IconWechat width={38} height={38} />
                    <span>{status === 'error' ? '二维码加载失败' : '同意协议后加载二维码'}</span>
                  </>
                )}
              </div>
            )}

            {status === 'confirming' ? (
              <div className="login-qr-overlay">
                <span className="login-check"><IconCheck width={30} height={30} /></span>
                <strong>微信授权成功</strong>
                <span>正在安全登录，请稍候</span>
              </div>
            ) : null}

            {status === 'expired' || status === 'error' ? (
              <div className="login-qr-overlay">
                <strong>{status === 'expired' ? '二维码已失效' : '暂时无法完成登录'}</strong>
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
                <span><i className="login-waiting-dot" />等待扫码</span>
                <p>使用微信扫描二维码，并在手机上确认登录</p>
              </>
            ) : status === 'confirming' ? (
              <p>正在校验微信登录凭证…</p>
            ) : status === 'expired' ? (
              <p>请刷新二维码后重新扫码</p>
            ) : (
              <p>二维码 {ticket ? Math.round(ticket.expiresIn / 60) : 5} 分钟内有效</p>
            )}
          </div>

          <p className="login-storage-note">登录用于公众号草稿能力；主题、视图等个性化设置仍仅保存在当前浏览器。</p>

          <label className="login-agreement">
            <input
              type="checkbox"
              checked={agreed}
              disabled={status === 'confirming'}
              onChange={(event) => setAgreed(event.target.checked)}
            />
            <span>我已阅读并同意《用户服务协议》和《隐私政策》</span>
          </label>
        </div>
      ) : (
        <div className="empty-config">
          <p>当前没有配置微信开放平台网站应用，暂时无法扫码登录。</p>
          <ul>
            <li>需要开放平台「网站应用」的 AppID 与 AppSecret</li>
            <li>回调域名必须已在开放平台登记，并指向本服务</li>
            <li>凭据也可以写在项目根目录的 .env 中</li>
          </ul>
          <button type="button" className="btn btn-primary" onClick={onOpenSettings}>
            去填写发布设置
          </button>
        </div>
      )}
    </Dialog>
  );
}
