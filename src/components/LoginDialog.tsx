import { useEffect, useState } from 'react';
import type { AuthStatus, WechatUser } from '../../shared/types';
import { api } from '../lib/api';
import { Dialog } from './Dialog';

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

export function LoginDialog({ auth, onClose, onLoggedIn, onOpenSettings }: LoginDialogProps) {
  const [qrUrl, setQrUrl] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const configured = Boolean(auth?.qr.configured);

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;

    api
      .createQrLogin()
      .then((result) => {
        if (!cancelled) setQrUrl(result.url);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      });

    return () => {
      cancelled = true;
    };
  }, [configured]);

  useEffect(() => {
    const onMessage = async (event: MessageEvent<LoginMessage>) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.type !== 'mdnote-wechat-login') return;

      if (data.error) {
        setError(`微信返回错误：${data.error}`);
        return;
      }
      if (!data.code || !data.state) {
        setError('回调缺少 code / state，请重新扫码');
        return;
      }

      try {
        setStatus('正在校验登录…');
        const result = await api.login(data.code, data.state);
        onLoggedIn(result.user);
        onClose();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        setStatus('');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onClose, onLoggedIn]);

  return (
    <Dialog
      title="微信扫码登录"
      description="登录后可把文章直接提交到公众号草稿箱；不登录也能正常排版与复制。"
      onClose={onClose}
      width={480}
    >
      {error ? <div className="alert alert-error">{error}</div> : null}

      {configured ? (
        <div className="qr-panel">
          {qrUrl ? (
            <iframe className="qr-frame" src={qrUrl} title="微信扫码登录" />
          ) : (
            <div className="qr-placeholder">
              <span className="spinner" />
              正在获取二维码…
            </div>
          )}
          <p className="hint">使用微信扫描二维码，登录信息只会保存在本机服务端会话里。</p>
          {status ? <p className="hint">{status}</p> : null}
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
