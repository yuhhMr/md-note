import type { ViewMode } from '../../shared/types';
import { useNoticeStore } from '../stores/noticeStore';
import { Dialog } from './Dialog';
import { IconSettings } from './icons';

interface SettingsDialogProps {
  view: ViewMode;
  mode: 'phone' | 'desktop';
  onViewChange: (view: ViewMode) => void;
  onModeChange: (mode: 'phone' | 'desktop') => void;
  onClose: () => void;
}

/** 偏好设置：仅保留通用界面与通知偏好。 */
export function SettingsDialog({ view, mode, onViewChange, onModeChange, onClose }: SettingsDialogProps) {
  const noticeEnabled = useNoticeStore((state) => state.enabled);
  const setNoticeEnabled = useNoticeStore((state) => state.setEnabled);

  return (
    <Dialog
      title="偏好设置"
      titleIcon={<IconSettings width={17} height={17} />}
      description="所有偏好仅保存在当前浏览器。"
      width={520}
      onClose={onClose}
    >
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
