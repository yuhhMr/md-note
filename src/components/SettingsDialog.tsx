import { useState } from 'react';
import type { ViewMode } from '../../shared/types';
import { loadCloudNoteConfig, saveCloudNoteConfig, type CloudNoteConfig } from '../lib/cloudNoteSettings';
import { useNoticeStore } from '../stores/noticeStore';
import { Dialog } from './Dialog';
import { TextField } from './TextField';

interface SettingsDialogProps {
  view: ViewMode;
  mode: 'phone' | 'desktop';
  onViewChange: (view: ViewMode) => void;
  onModeChange: (mode: 'phone' | 'desktop') => void;
  onClose: () => void;
}

/**
 * 系统设置：偏好与通知保存在本机；
 * 云端笔记首期只支持 WebDAV，凭证同样只存在当前浏览器。
 */
export function SettingsDialog({ view, mode, onViewChange, onModeChange, onClose }: SettingsDialogProps) {
  const noticeEnabled = useNoticeStore((state) => state.enabled);
  const setNoticeEnabled = useNoticeStore((state) => state.setEnabled);

  const [cloud, setCloud] = useState<CloudNoteConfig>(loadCloudNoteConfig);
  const [cloudError, setCloudError] = useState('');
  const [cloudSaved, setCloudSaved] = useState(false);

  const patchCloud = (patch: Partial<CloudNoteConfig>) => {
    setCloud((current) => ({ ...current, ...patch }));
    setCloudError('');
    setCloudSaved(false);
  };

  const saveCloud = () => {
    if (cloud.enabled && (!cloud.url.trim() || !cloud.username.trim())) {
      setCloudError('启用云端笔记前，请先填写服务地址与账号。');
      return;
    }
    saveCloudNoteConfig({
      ...cloud,
      url: cloud.url.trim(),
      username: cloud.username.trim()
    });
    setCloudSaved(true);
    window.setTimeout(() => setCloudSaved(false), 2000);
  };

  return (
    <Dialog title="偏好设置" description="偏好保存在本机，不随账号同步。" width={460} onClose={onClose}>
      <section className="settings-section">
        <h3>界面</h3>

        <div className="settings-row">
          <div className="settings-label">
            <strong>默认视图</strong>
            <span>打开工作台时的初始分栏方式</span>
          </div>
          <div className="settings-segment">
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={view === option.value ? 'is-active' : ''}
                onClick={() => onViewChange(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="settings-row">
          <div className="settings-label">
            <strong>预览设备</strong>
            <span>预览区的默认画布宽度</span>
          </div>
          <div className="settings-segment">
            <button type="button" className={mode === 'phone' ? 'is-active' : ''} onClick={() => onModeChange('phone')}>
              手机
            </button>
            <button type="button" className={mode === 'desktop' ? 'is-active' : ''} onClick={() => onModeChange('desktop')}>
              桌面
            </button>
          </div>
        </div>
      </section>

      <section className="settings-section">
        <h3>通知</h3>

        <div className="settings-row">
          <div className="settings-label">
            <strong>消息通知</strong>
            <span>关闭后不再请求开放平台未读消息</span>
          </div>
          <Switch checked={noticeEnabled} label="消息通知" onChange={setNoticeEnabled} />
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-head">
          <h3>云端笔记</h3>
          <Switch checked={cloud.enabled} label="启用云端笔记" onChange={(enabled) => patchCloud({ enabled })} />
        </div>

        <div className="settings-section-hint">协议：WebDAV（坚果云、Nextcloud、群晖等）</div>

        <div className={`settings-fields${cloud.enabled ? '' : ' is-disabled'}`}>
          <TextField
            label="服务地址"
            value={cloud.url}
            placeholder="https://dav.jianguoyun.com/dav/"
            maxLength={200}
            onChange={(url) => patchCloud({ url })}
          />
          <TextField
            label="账号"
            value={cloud.username}
            placeholder="登录账号"
            maxLength={64}
            onChange={(username) => patchCloud({ username })}
          />
          <TextField
            label="密码 / 应用密码"
            type="password"
            value={cloud.password}
            placeholder="输入密码或应用密码"
            maxLength={128}
            onChange={(password) => patchCloud({ password })}
          />

          <div className="settings-save-row">
            {cloudError ? <span className="profile-tip is-error">{cloudError}</span> : null}
            {cloudSaved ? <span className="profile-tip is-ok">配置已保存到本机。</span> : null}
            <button type="button" className="btn btn-primary" onClick={saveCloud}>
              保存配置
            </button>
          </div>
        </div>

        <p className="settings-note">云端凭证只保存在当前浏览器，不会上传到墨笺服务端。</p>
      </section>

      <p className="settings-note">登录凭证与第三方密钥由服务端保管，不在此处配置。</p>
    </Dialog>
  );
}

const VIEW_OPTIONS: Array<{ value: ViewMode; label: string }> = [
  { value: 'split', label: '双栏' },
  { value: 'focus', label: '专注' },
  { value: 'preview', label: '预览' }
];

function Switch({
  checked,
  label,
  onChange
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`ui-switch${checked ? ' is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="ui-switch-thumb" />
    </button>
  );
}
