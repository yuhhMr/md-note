import { useEffect, useState } from 'react';
import type { SettingsPayload, SettingsView } from '../../shared/types';
import { workbenchApi } from '../lib/workbenchApi';
import { Dialog } from './Dialog';

interface SettingsDialogProps {
  onClose: () => void;
  onSaved: () => void;
}

export function SettingsDialog({ onClose, onSaved }: SettingsDialogProps) {
  const [view, setView] = useState<SettingsView | null>(null);
  const [form, setForm] = useState<SettingsPayload>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    workbenchApi
      .settings()
      .then((data) => {
        setView(data);
        setForm({
          openAppId: data.openAppId,
          openAppSecret: '',
          mpAppId: data.mpAppId,
          mpAppSecret: '',
          callbackBase: data.callbackBase
        });
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, []);

  const update = (key: keyof SettingsPayload, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const next = await workbenchApi.saveSettings(form);
      setView(next);
      setForm((prev) => ({ ...prev, openAppSecret: '', mpAppSecret: '' }));
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="发布设置"
      description="凭证只保存在本机 .data/wechat.json（已加入 .gitignore），不会回传到浏览器。"
      width={560}
      onClose={onClose}
      footer={
        <>
          <span className="dialog-footnote">
            {view?.source === 'env' ? '当前生效凭证来自环境变量' : view?.source === 'file' ? '当前凭证来自页面保存' : '尚未配置凭证'}
          </span>
          <div className="dialog-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              取消
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? '保存中…' : '保存'}
            </button>
          </div>
        </>
      }
    >
      {error ? <div className="alert alert-error">{error}</div> : null}

      {view?.source === 'env' ? (
        <div className="alert alert-info">
          检测到 .env 里已配置凭证，环境变量优先级更高，页面保存的值不会覆盖。
        </div>
      ) : null}

      <section className="form-section">
        <h3>开放平台（扫码登录）</h3>
        <label className="field">
          <span>网站应用 AppID</span>
          <input
            value={form.openAppId ?? ''}
            onChange={(event) => update('openAppId', event.target.value)}
            placeholder="wx..."
          />
        </label>
        <label className="field">
          <span>网站应用 AppSecret</span>
          <input
            value={form.openAppSecret ?? ''}
            onChange={(event) => update('openAppSecret', event.target.value)}
            placeholder={view?.openAppSecret || '填写后保存，留空表示不修改'}
          />
        </label>
        <label className="field">
          <span>回调地址前缀（可选）</span>
          <input
            value={form.callbackBase ?? ''}
            onChange={(event) => update('callbackBase', event.target.value)}
            placeholder={`${window.location.origin}（默认使用当前站点）`}
          />
        </label>
        <p className="hint">
          回调地址：{`${(form.callbackBase || window.location.origin).replace(/\/+$/, '')}/api/auth/callback`}
        </p>
      </section>

      <section className="form-section">
        <h3>公众号（提交草稿）</h3>
        <label className="field">
          <span>公众号 AppID</span>
          <input
            value={form.mpAppId ?? ''}
            onChange={(event) => update('mpAppId', event.target.value)}
            placeholder="wx..."
          />
        </label>
        <label className="field">
          <span>公众号 AppSecret</span>
          <input
            value={form.mpAppSecret ?? ''}
            onChange={(event) => update('mpAppSecret', event.target.value)}
            placeholder={view?.mpAppSecret || '填写后保存，留空表示不修改'}
          />
        </label>
        <p className="hint">
          调用公众号接口的服务器公网 IP 必须加入「基本配置 → IP 白名单」，否则会返回 40164。
        </p>
      </section>
    </Dialog>
  );
}
