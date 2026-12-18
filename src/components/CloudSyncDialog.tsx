import { useState } from 'react';
import { loadCloudNoteConfig, saveCloudNoteConfig, type CloudNoteConfig } from '../lib/cloudNoteSettings';
import { Dialog } from './Dialog';
import { TextField } from './TextField';

interface CloudSyncDialogProps {
  onClose: () => void;
}

/** 云端同步：按同步方式与协议分 tab，当前支持 WebDAV，后续可扩展 S3 / Git。 */
export function CloudSyncDialog({ onClose }: CloudSyncDialogProps) {
  const [cloud, setCloud] = useState<CloudNoteConfig>(loadCloudNoteConfig);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const patch = (value: Partial<CloudNoteConfig>) => {
    setCloud((current) => ({ ...current, ...value }));
    setError('');
    setSaved(false);
  };

  const save = () => {
    if (cloud.enabled && (!cloud.url.trim() || !cloud.username.trim())) {
      setError('请先填写服务地址与账号。');
      return;
    }
    saveCloudNoteConfig({ ...cloud, url: cloud.url.trim(), username: cloud.username.trim() });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <Dialog
      title="云端同步"
      description="选择同步协议，管理云端存储配置。"
      width={480}
      onClose={onClose}
      footer={
        <>
          {error ? (
            <span className="profile-tip is-error">{error}</span>
          ) : (
            <span className="cloud-note">{saved ? '配置已保存。' : '凭证仅保存在本机。'}</span>
          )}
          <button type="button" className="btn btn-primary" onClick={save}>
            保存配置
          </button>
        </>
      }
    >
      <div className="settings-card">
        <div className="settings-row">
          <div className="settings-label">
            <strong>启用云端同步</strong>
            <span>将笔记保存到你的云端存储</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cloud.enabled}
            aria-label="启用云端同步"
            className={`ui-switch${cloud.enabled ? ' is-on' : ''}`}
            onClick={() => patch({ enabled: !cloud.enabled })}
          >
            <span className="ui-switch-thumb" />
          </button>
        </div>

        {/* 固定高度：开关只切换内容，不改变卡片与弹窗尺寸 */}
        <div className="cloud-body">
          {cloud.enabled ? (
            <>
              <div className="cloud-tabs" role="tablist" aria-label="同步协议">
                <button type="button" role="tab" aria-selected="true" className="is-active">
                  WebDAV
                </button>
              </div>

              <div className="cloud-form">
                <TextField
                  label="服务地址"
                  value={cloud.url}
                  placeholder="https://dav.jianguoyun.com/dav/"
                  maxLength={200}
                  onChange={(url) => patch({ url })}
                />
                <TextField
                  label="账号"
                  value={cloud.username}
                  placeholder="登录账号"
                  maxLength={64}
                  onChange={(username) => patch({ username })}
                />
                <TextField
                  label="密码 / 应用密码"
                  type="password"
                  value={cloud.password}
                  placeholder="密码或应用专用密码"
                  maxLength={128}
                  onChange={(password) => patch({ password })}
                />
              </div>
            </>
          ) : (
            <p className="cloud-empty">开启后可配置云端同步服务</p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
