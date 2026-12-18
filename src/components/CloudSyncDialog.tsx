import { useState } from 'react';
import { loadCloudNoteConfig, saveCloudNoteConfig, type CloudNoteConfig } from '../lib/cloudNoteSettings';
import { Dialog } from './Dialog';
import { IconCloud, IconHelp } from './icons';
import { TextField } from './TextField';

interface CloudSyncDialogProps {
  onClose: () => void;
}

/** 云端同步：启用后按协议配置连接信息；当前支持 WebDAV。 */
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
      setError('请先填写地址与账号。');
      return;
    }
    saveCloudNoteConfig({ ...cloud, url: cloud.url.trim(), username: cloud.username.trim() });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <Dialog
      title="云端同步"
      titleIcon={<IconCloud width={17} height={17} />}
      width={480}
      onClose={onClose}
      footer={
        <>
          {error ? (
            <span className="profile-tip is-error">{error}</span>
          ) : (
            <span className="cloud-note">{saved ? '配置已保存。' : '配置仅保存在当前浏览器。'}</span>
          )}
          <div className="dialog-actions">
            <span
              className="cloud-test-slot has-tooltip"
              data-tooltip="连接检测能力将在后续版本开放"
              tabIndex={0}
              aria-label="连接检测能力将在后续版本开放"
            >
              <button type="button" className="btn btn-ghost" disabled>
                测试连接
              </button>
            </span>
            <button type="button" className="btn btn-primary" onClick={save}>
              保存配置
            </button>
          </div>
        </>
      }
    >
      <div className="cloud-flow">
        <section className="cloud-enable">
          <div className="cloud-enable-copy">
            <strong>启用云端同步</strong>
            <span>开启后，可在文件管理器中同步文档</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cloud.enabled}
            aria-label={cloud.enabled ? '停用云端同步' : '启用云端同步'}
            className={`ui-switch${cloud.enabled ? ' is-on' : ''}`}
            onClick={() => patch({ enabled: !cloud.enabled })}
          >
            <span className="ui-switch-thumb" />
          </button>
        </section>

        <section className={`cloud-protocol${cloud.enabled ? '' : ' is-pending'}`} aria-disabled={!cloud.enabled}>
          <h3 className="cloud-section-title">
            同步协议
            <span
              className="cloud-help has-tooltip"
              data-tooltip="选择用于连接和同步云端文档的协议"
              tabIndex={0}
              aria-label="查看同步协议说明"
            >
              <IconHelp width={13} height={13} />
            </span>
          </h3>

          {/* 固定高度：启用前后只切换内容，不改变弹窗尺寸。 */}
          <div className="cloud-body">
            {cloud.enabled ? (
              <>
                <div className="cloud-tabs" role="tablist" aria-label="同步协议">
                  <button type="button" role="tab" aria-selected="true" className="is-active">
                    WebDAV
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected="false"
                    className="has-tooltip"
                    data-tooltip="即将支持"
                    disabled
                  >
                    S3
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected="false"
                    className="has-tooltip"
                    data-tooltip="即将支持"
                    disabled
                  >
                    GitHub
                  </button>
                </div>

                <div className="cloud-form">
                  <TextField
                    label="地址"
                    labelHint="支持坚果云、群晖及其他兼容 WebDAV 的 NAS"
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
                    label="密钥"
                    labelHint="推荐使用应用专用密钥，部分服务也称为应用密码"
                    type="password"
                    value={cloud.password}
                    placeholder="应用专用密钥"
                    maxLength={128}
                    onChange={(password) => patch({ password })}
                  />
                </div>
              </>
            ) : (
              <p className="cloud-empty">请先启用云端同步</p>
            )}
          </div>
        </section>
      </div>
    </Dialog>
  );
}
