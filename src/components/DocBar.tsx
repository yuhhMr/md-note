import type { ViewMode } from '../../shared/types';
import { IconColumns, IconDoc, IconEye, IconPanelLeft, IconPen, IconUpload } from './icons';

interface DocBarProps {
  filename: string;
  filePath: string;
  words: number;
  chars: number;
  view: ViewMode;
  sidebarOpen: boolean;
  onViewChange: (view: ViewMode) => void;
  onToggleSidebar: () => void;
  onImportFile: (file: File) => void;
}

const VIEWS: Array<{ id: ViewMode; label: string; icon: typeof IconColumns }> = [
  { id: 'split', label: '双栏对照', icon: IconColumns },
  { id: 'focus', label: '专注写入', icon: IconPen },
  { id: 'preview', label: '预览视图', icon: IconEye }
];

/** 文档栏：侧栏开关、文件信息、导入与视图切换。 */
export function DocBar({
  filename,
  filePath,
  words,
  chars,
  view,
  sidebarOpen,
  onViewChange,
  onToggleSidebar,
  onImportFile
}: DocBarProps) {
  const hasDocument = Boolean(filename);

  return (
    <div className={`doc-bar${hasDocument ? '' : ' is-empty'}`}>
      <div className="doc-meta">
        <button
          type="button"
          className={`doc-sidebar-btn${sidebarOpen ? ' is-active' : ''}`}
          data-tooltip={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          aria-label={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          aria-pressed={sidebarOpen}
          onClick={onToggleSidebar}
        >
          <IconPanelLeft width={15} height={15} />
        </button>
        <span className="doc-file" title={filePath || '未选择文件'}>
          <IconDoc width={15} height={15} />
          <strong>{filename || '未选择文件'}</strong>
        </span>
        {hasDocument ? (
          <>
            <span className="doc-stats">
              {words} 字 · {chars} 字符
            </span>
            <label className="btn btn-quiet">
              <IconUpload width={14} height={14} />
              <span>导入</span>
              <input
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onImportFile(file);
                  event.target.value = '';
                }}
              />
            </label>
          </>
        ) : null}
      </div>

      {hasDocument ? (
        <div className="view-tabs" role="tablist" aria-label="视图模式">
          {VIEWS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={view === item.id}
                className={`view-tab${view === item.id ? ' is-active' : ''}`}
                onClick={() => onViewChange(item.id)}
              >
                <Icon width={15} height={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <span />
      )}

      <div className="doc-actions" />
    </div>
  );
}
