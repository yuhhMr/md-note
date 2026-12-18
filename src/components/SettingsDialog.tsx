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

type SettingsTab = 'general' | 'sync';

/** 偏好设置：顶部 tabs 分「通用 / 同步」，面板固定高度，切换不改变弹窗尺寸。 */
export function SettingsDialog({ view, mode, onViewChange, onModeChange, onClose }: SettingsDialogProps) {
  const noticeEnabled = useNoticeStore((state) => state.enabled);
  const setNoticeEnabled = useNoticeStore((state) => state.setEnabled);

  const [tab, setTab] = useState<SettingsTab>('general');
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
      setCloudError('请先填写服务地址与账号。');
      return;
    }
    saveCloudNoteConfig({ ...cloud, url: cloud.url.trim(), username: cloud.username.trim() });
    setCloudSaved(true);
    window.setTimeout(() => setCloudSaved(false), 2000);
  };

  return (
    <Dialog title="偏好设置" description="所有偏好仅保存在当前浏览器。" width={520} onClose={onClose}>
      <div className="settings-tabs" role="tablist" aria-label="设置分类">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'general'}
          className={tab === 'general' ? 'is-active' : ''}
          onClick={() => setTab('general')}
        >
          通用
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sync'}
          className={tab === 'sync' ? 'is-active' : ''}
          onClick={() => setTab('sync')}
        >
          同步
        </button>
      </div>

      <div className="settings-panel">
        {tab === 'general' ? (
          <>
            <section className="settings-section">
              <h3>界面</h3>
              <div className="settings-card">
                <div className="settings-row">
                  <div className="settings-label">
                    <strong>默认视图</strong>
                    <span>打开工作台时使用的分栏方式</span>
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
                    <span>预览区默认的画布宽度</span>
                  </div>
                  <div className="settings-segment">
                    <button
                      type="button"
                      className={mode === 'phone' ? 'is-active' : ''}
                      onClick={() => onModeChange('phone')}
                    >
                      手机
                    </button>
                    <button
                      type="button"
                      className={mode === 'desktop' ? 'is-active' : ''}
                      onClick={() => onModeChange('desktop')}
                    >
                      桌面
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="settings-section">
              <h3>通知</h3>
              <div className="settings-card">
                <div className="settings-row">
                  <div className="settings-label">
                    <strong>消息通知</strong>
                    <span>接收开放平台的系统通知</span>
                  </div>
                  <Switch checked={noticeEnabled} label="消息通知" onChange={setNoticeEnabled} />
                </div>
              </div>
            </section>
          </>
        ) : (
          <section className="settings-section">
            <h3>云端同步</h3>
            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-label">
                  <strong>云端同步</strong>
                  <span>将笔记保存到你的云端存储</span>
                </div>
                <Switch checked={cloud.enabled} label="启用云端同步" onChange={(enabled) => patchCloud({ enabled })} />
              </div>

              {/* 固定高度：开关只切换内容，不改变卡片与弹窗尺寸 */}
              <div className="cloud-body">
                {cloud.enabled ? (
                  <>
                    <div className="cloud-tabs" role="tablist" aria-label="配置类型">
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
                        placeholder="密码或应用专用密码"
                        maxLength={128}
                        onChange={(password) => patchCloud({ password })}
                      />

                      <div className="settings-save-row">
                        {cloudError ? (
                          <span className="profile-tip is-error">{cloudError}</span>
                        ) : (
                          <span className="cloud-note">
                            {cloudSaved ? '配置已保存。' : '凭证仅保存在本机，不会上传服务端。'}
                          </span>
                        )}
                        <button type="button" className="btn btn-primary" onClick={saveCloud}>
                          保存配置
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="cloud-empty">开启后可配置云端同步服务</p>
                )}
              </div>
            </div>
          </section>
        )}
      </div>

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
